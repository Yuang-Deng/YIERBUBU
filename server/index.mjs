import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dbPath = resolve(process.env.YIERBUBU_DB ?? 'server/.data/friends.sqlite');
mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    quiet INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS pairs (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, guest TEXT, expires INTEGER NOT NULL,
    active INTEGER NOT NULL DEFAULT 0, owner_read INTEGER NOT NULL DEFAULT 0,
    guest_read INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY, pair TEXT NOT NULL, sender TEXT NOT NULL,
    request TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, time INTEGER NOT NULL,
    UNIQUE (pair, sender, request)
  );
  CREATE INDEX IF NOT EXISTS messages_pair ON messages(pair, id);
`);

const bytes = (length) => randomBytes(length).toString('hex');
const hash = (token) => createHash('sha256').update(token).digest('hex');
const port = process.env.YIERBUBU_PORT ?? 4319;
const accessKey = process.env.YIERBUBU_JOIN_KEY;
const presence = new Map();
const visits = new Map();
const registrations = new Map();
const waiting = new Set();
const gifts = new Set(['heart', 'flowers', 'tea']);
const playDuration = new Map([['highFive', 2150], ['hug', 2500], ['milkTea', 3950]]);
const onlineMs = 18_000;
const pendingMs = 10_000;
const epoch = bytes(12);
let revision = 0;

function notify() {
  revision += 1;
  for (const wake of waiting) wake();
}

function waitForChange(res) {
  return new Promise((resolve) => {
    const timer = setTimeout(wake, 5_000);
    function wake() {
      clearTimeout(timer);
      waiting.delete(wake);
      res.off('close', wake);
      resolve();
    }
    waiting.add(wake);
    res.on('close', wake);
  });
}

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function label(value, limit) {
  const clean = typeof value === 'string' ? value.trim() : '';
  check(clean.length > 0 && clean.length <= limit, `请输入 1 到 ${limit} 字`);
  return clean;
}

function pairFor(id, now) {
  return db.prepare(`
    SELECT * FROM pairs WHERE (owner = ? OR guest = ?) AND (active = 1 OR expires > ?)
  `).get(id, id, now);
}

function peerId(pair, id) {
  return pair.owner === id ? pair.guest : pair.owner;
}

function visitFor(pair, now) {
  const visit = visits.get(pair.id);
  if (visit && (!presence.has(visit.from) || !presence.has(visit.to) ||
      (visit.phase === 'pending' && visit.expires <= now))) {
    visits.delete(pair.id);
    return null;
  }
  return visit ?? null;
}

function canPlay(visit) {
  return presence.get(visit.from)?.visitActions && presence.get(visit.to)?.visitActions;
}

function startInteraction(visit, motion, startsAt) {
  visit.interaction = {
    id: bytes(12), motion, host: presence.get(visit.to).character,
    startsAt, endsAt: startsAt + playDuration.get(motion),
  };
}

function rows(pair, before = Number.MAX_SAFE_INTEGER, giftsOnly = false) {
  const messages = db.prepare(`
    SELECT id, sender, kind, body, time FROM messages
    WHERE pair = ? AND id < ? AND (? = 0 OR kind = 'gift') ORDER BY id DESC LIMIT 51
  `).all(pair, before, Number(giftsOnly));
  return { messages: messages.slice(0, 50).reverse(), more: messages.length > 50 };
}

function snapshot(device, now) {
  const pair = pairFor(device.id, now);
  const own = { id: device.id, name: device.name, quiet: !!device.quiet };
  const result = { epoch, revision, serverTime: now, own, binding: null, peer: null, visit: null, unread: 0, messages: [], more: false };
  if (!pair) return result;
  const owner = pair.owner === own.id;
  const other = peerId(pair, own.id);
  const peer = other && db.prepare('SELECT name, quiet FROM devices WHERE id = ?').get(other);
  result.binding = { id: pair.id, owner, phase: pair.active ? 'bound' : pair.guest ? 'confirm' : 'invite',
    ...(owner && !pair.active ? { code: pair.id } : {}) };
  if (peer) result.peer = { name: peer.name, quiet: !!peer.quiet, online: presence.has(other) };
  if (pair.active) {
    const visit = visitFor(pair, now);
    if (visit) result.visit = {
      ...visit, canPlay: !!canPlay(visit),
      interaction: visit.interaction?.endsAt > now ? visit.interaction : undefined,
    };
    result.unread = db.prepare('SELECT count(*) AS total FROM messages WHERE pair = ? AND sender <> ? AND id > ?')
      .get(pair.id, own.id, owner ? pair.owner_read : pair.guest_read).total;
    Object.assign(result, rows(pair.id));
  }
  return result;
}

function sweep() {
  const now = Date.now();
  let changed = false;
  for (const [id, state] of presence) {
    if (state.until <= now) { presence.delete(id); changed = true; }
  }
  for (const [id, visit] of visits) {
    if (!presence.has(visit.from) || !presence.has(visit.to) ||
        (visit.phase === 'pending' && visit.expires <= now)) {
      visits.delete(id);
      changed = true;
    } else if (visit.interaction?.endsAt <= now) {
      delete visit.interaction;
      changed = true;
    }
  }
  for (const [ip, info] of registrations) {
    if (info.until <= now) registrations.delete(ip);
  }
  if (db.prepare('DELETE FROM pairs WHERE active = 0 AND expires <= ?').run(now).changes) changed = true;
  if (changed) notify();
}
setInterval(sweep, 1_000).unref();

async function bodyOf(req) {
  let size = 0;
  const parts = [];
  for await (const part of req) {
    size += part.length;
    check(size <= 4096, '请求太长', 413);
    parts.push(part);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(parts).toString()); } catch { check(false, '请求格式有误'); }
  check(body && typeof body === 'object' && !Array.isArray(body), '请求格式有误');
  return body;
}

const server = createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ['http://127.0.0.1:1420', 'http://localhost:1420', 'tauri://localhost', 'http://tauri.localhost',
    'https://tauri.localhost', 'null'].includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const send = (code, data) => { if (!res.destroyed) res.writeHead(code).end(JSON.stringify(data)); };
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.writeHead(204).end();
    return;
  }
  try {
    if (req.method === 'GET' && req.url === '/health') return send(200, { ok: true });
    check(req.method === 'POST', '找不到该操作', 404);
    check(req.headers['content-type']?.split(';')[0] === 'application/json', '请求格式有误', 415);
    const body = await bodyOf(req);
    const now = Date.now();
    if (req.url === '/register') {
      const name = label(body.name, 20);
      const ip = req.socket.remoteAddress;
      const limit = registrations.get(ip) ?? { count: 0, until: now + 60_000 };
      check(limit.count < 20, '创建过于频繁，请稍后再试', 429);
      registrations.set(ip, { ...limit, count: limit.count + 1 });
      if (accessKey) {
        const candidate = typeof body.accessKey === 'string' ? body.accessKey : '';
        check(timingSafeEqual(Buffer.from(hash(candidate), 'hex'), Buffer.from(hash(accessKey), 'hex')),
          '服务接入码有误', 403);
      }
      const token = bytes(32);
      db.prepare('INSERT INTO devices (id, token, name) VALUES (?, ?, ?)').run(bytes(12), hash(token), name);
      return send(201, { token });
    }
    const token = req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
    const device = token && db.prepare('SELECT id, name, quiet FROM devices WHERE token = ?').get(hash(token));
    check(device, '设备身份无效，请重新连接服务', 401);
    const id = device.id;

    if (req.url === '/sync') {
      check(body.character === '一二' || body.character === '布布', '角色无效');
      check(typeof body.session === 'string' && /^[0-9a-f]{32}$/.test(body.session), '会话无效');
      const previous = presence.get(id);
      const visitActions = body.visitActions === true;
      presence.set(id, { until: now + onlineMs, session: body.session, character: body.character, visitActions });
      if (previous?.session !== body.session) {
        const pair = pairFor(id, now);
        if (pair) visits.delete(pair.id);
        notify();
      } else if (previous.visitActions !== visitActions) notify();
      if (body.epoch === epoch && body.revision === revision) await waitForChange(res);
      const current = db.prepare('SELECT id, name, quiet FROM devices WHERE id = ?').get(id);
      return send(200, snapshot(current, Date.now()));
    }

    const pair = pairFor(id, now);
    const owner = pair?.owner === id;
    switch (req.url) {
      case '/invite':
        check(!pair, '请先解除当前绑定或取消邀请', 409);
        db.prepare('INSERT INTO pairs (id, owner, expires) VALUES (?, ?, ?)').run(bytes(8), id, now + 10 * 60_000);
        break;
      case '/join': {
        check(!pair, '已有绑定或待确认邀请', 409);
        const code = typeof body.code === 'string' ? body.code.trim().toLowerCase() : '';
        const invited = db.prepare('SELECT * FROM pairs WHERE id = ? AND guest IS NULL AND expires > ?').get(code, now);
        check(invited && invited.owner !== id, '邀请码无效、已使用或已过期', 404);
        db.prepare('UPDATE pairs SET guest = ? WHERE id = ?').run(id, code);
        break;
      }
      case '/confirm':
        check(pair && owner && pair.guest && !pair.active && pair.id === body.binding, '邀请已变化，请重新确认', 409);
        db.prepare('UPDATE pairs SET active = 1 WHERE id = ?').run(pair.id);
        break;
      case '/unbind':
        check(pair && pair.id === body.binding, '绑定已变化', 409);
        db.exec('BEGIN');
        try {
          db.prepare('DELETE FROM messages WHERE pair = ?').run(pair.id);
          db.prepare('DELETE FROM pairs WHERE id = ?').run(pair.id);
          db.exec('COMMIT');
        } catch (error) { db.exec('ROLLBACK'); throw error; }
        visits.delete(pair.id);
        break;
      case '/quiet':
        check(typeof body.enabled === 'boolean', '免打扰设置无效');
        db.prepare('UPDATE devices SET quiet = ? WHERE id = ?').run(Number(body.enabled), id);
        device.quiet = Number(body.enabled);
        if (body.enabled && pair) {
          const visit = visitFor(pair, now);
          if (visit?.phase === 'pending' && visit.to === id) visits.delete(pair.id);
        }
        break;
      default: {
        check(pair?.active && pair.id === body.binding, '好友绑定已变化', 409);
        const other = peerId(pair, id);
        const visit = visitFor(pair, now);
        switch (req.url) {
          case '/visit': {
            check(!visit, '已有宠物在串门或准备出发', 409);
            const pet = presence.get(id);
            check(pet && presence.has(other), '好友暂时离线', 409);
            check(!db.prepare('SELECT quiet FROM devices WHERE id = ?').get(other).quiet, '好友正在免打扰', 409);
            visits.set(pair.id, { id: bytes(12), from: id, to: other, character: pet.character,
              phase: 'pending', expires: now + pendingMs });
            break;
          }
          case '/arrive':
            check(visit?.to === id && visit.id === body.visit && visit.phase === 'pending' && !device.quiet,
              '串门请求已结束', 409);
            visit.phase = 'visiting';
            if (canPlay(visit)) startInteraction(visit, 'highFive', now + 850);
            break;
          case '/play':
            check(visit?.phase === 'visiting' && visit.id === body.visit, '串门已经结束', 409);
            check(canPlay(visit), '双方都需要更新桌宠才能一起玩', 409);
            check(playDuration.has(body.motion), '互动动作无效');
            check(!visit.interaction || visit.interaction.endsAt <= now, '等当前动作结束再玩吧', 409);
            startInteraction(visit, body.motion, now + 230);
            break;
          case '/return':
            check(visit && visit.id === body.visit, '宠物已经回家', 409);
            visits.delete(pair.id);
            break;
          case '/message': {
            check(typeof body.request === 'string' && /^[0-9a-f]{32}$/.test(body.request), '消息编号无效');
            check(body.kind === 'text' || body.kind === 'gift', '消息类型无效');
            const value = body.kind === 'text' ? label(body.body, 500) : body.body;
            check(body.kind === 'text' || gifts.has(value), '礼物不存在');
            const sent = db.prepare('SELECT kind, body FROM messages WHERE pair = ? AND sender = ? AND request = ?')
              .get(pair.id, id, body.request);
            if (sent) {
              check(sent.kind === body.kind && sent.body === value, '消息编号已使用', 409);
              break;
            }
            if (body.kind === 'gift') {
              const recent = db.prepare("SELECT 1 FROM messages WHERE pair = ? AND sender = ? AND kind = 'gift' AND time > ?")
                .get(pair.id, id, now - 3_000);
              check(!recent, '等三秒再送下一件礼物', 429);
            }
            db.prepare('INSERT INTO messages (pair, sender, request, kind, body, time) VALUES (?, ?, ?, ?, ?, ?)')
              .run(pair.id, id, body.request, body.kind, value, now);
            break;
          }
          case '/history':
            check(Number.isSafeInteger(body.before) && body.before > 0, '历史游标无效');
            return send(200, rows(pair.id, body.before));
          case '/gifts':
            check(Number.isSafeInteger(body.before) && body.before > 0, '历史游标无效');
            return send(200, rows(pair.id, body.before, true));
          case '/read': {
            check(Number.isSafeInteger(body.through) && body.through > 0, '已读游标无效');
            const exists = db.prepare('SELECT 1 FROM messages WHERE pair = ? AND id = ?').get(pair.id, body.through);
            check(exists, '消息不存在', 404);
            db.prepare(owner ? 'UPDATE pairs SET owner_read = max(owner_read, ?) WHERE id = ?'
              : 'UPDATE pairs SET guest_read = max(guest_read, ?) WHERE id = ?').run(body.through, pair.id);
            break;
          }
          default: check(false, '找不到该操作', 404);
        }
      }
    }
    notify();
    send(200, snapshot(device, now));
  } catch (error) {
    if (!error.status) console.error(error);
    send(error.status ?? 500, { error: error.status ? error.message : '服务暂时无法处理请求' });
  }
});
server.listen(Number(port), '127.0.0.1', () => console.log(`好友服务 http://127.0.0.1:${server.address().port}`));
