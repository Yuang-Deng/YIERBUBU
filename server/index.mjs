import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

process.umask(0o077);
const dbPath = resolve(process.env.YIERBUBU_DB ?? 'server/.data/friends.sqlite');
mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA busy_timeout = 3000;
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
  CREATE TABLE IF NOT EXISTS pair_codes (
    id TEXT PRIMARY KEY, code_hash TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL,
    first TEXT, second TEXT, first_confirmed INTEGER NOT NULL DEFAULT 0,
    second_confirmed INTEGER NOT NULL DEFAULT 0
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
const trustProxy = process.env.YIERBUBU_TRUST_PROXY === '1';
const pairLimit = 10;
const codeLifetime = 24 * 60 * 60_000;
const presence = new Map();
const visits = new Map();
const claimAttempts = new Map();
let claimWindow = { until: 0, count: 0 };
const waiting = new Set();
const gifts = new Set(['heart', 'flowers', 'tea']);
const playDuration = new Map([
  ['highFive', 2600], ['wave', 2800], ['milkTea', 4200], ['petCat', 4600],
  ['chase', 4300], ['cookie', 4600], ['bubbles', 4400], ['dance', 4100], ['photo', 3900],
  ['hug', 3600], ['snuggle', 3400], ['carry', 4800], ['ride', 4800], ['bath', 5200],
  ['pat', 3800], ['kiss', 3700],
]);
const affection = new Set(['hug', 'snuggle', 'carry', 'ride', 'bath', 'pat', 'kiss']);
const legacyActions = ['highFive', 'hug', 'milkTea'];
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

function writeTransaction(run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function issueCode() {
  return writeTransaction(() => {
    const now = Date.now();
    const used = db.prepare(`
      SELECT (SELECT count(*) FROM pairs WHERE active = 1)
           + (SELECT count(*) FROM pair_codes WHERE expires > ?) AS total
    `).get(now).total;
    check(used < pairLimit, '10 组配对名额已满');
    const code = bytes(16);
    const expires = now + codeLifetime;
    db.prepare('INSERT INTO pair_codes (id, code_hash, expires) VALUES (?, ?, ?)')
      .run(bytes(16), hash(code), expires);
    return { code, expiresAt: new Date(expires).toISOString(), remaining: pairLimit - used - 1 };
  });
}

function pairFor(id) {
  return db.prepare('SELECT * FROM pairs WHERE active = 1 AND (owner = ? OR guest = ?)').get(id, id);
}

function pendingFor(id, now) {
  return db.prepare(`
    SELECT * FROM pair_codes WHERE (first = ? OR second = ?) AND expires > ?
  `).get(id, id, now);
}

function deviceFor(token) {
  return token && db.prepare('SELECT id, name, quiet FROM devices WHERE token = ?').get(hash(token));
}

function limitClaims(req, now) {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = trustProxy && req.socket.remoteAddress === '127.0.0.1' &&
    typeof forwarded === 'string' && isIP(forwarded.trim()) ? forwarded.trim() : req.socket.remoteAddress;
  if (claimWindow.until <= now) claimWindow = { until: now + 60_000, count: 0 };
  check(claimWindow.count < 120, '配对尝试过多，请稍后再试', 429);
  claimWindow.count += 1;
  const existing = claimAttempts.get(ip);
  const limit = existing?.until > now ? existing : { until: now + 60_000, count: 0 };
  check(limit.count < 25, '配对尝试过多，请稍后再试', 429);
  limit.count += 1;
  claimAttempts.set(ip, limit);
}

function claimCode(token, body, now) {
  const code = typeof body.code === 'string' ? body.code.trim().toLowerCase() : '';
  check(token && /^[0-9a-f]{32}$/.test(code), '配对码格式有误');
  return writeTransaction(() => {
    const room = db.prepare('SELECT * FROM pair_codes WHERE code_hash = ? AND expires > ?').get(hash(code), now);
    check(room, '配对码已失效，请使用新码', 404);
    let device = deviceFor(token);
    if (device) {
      check(!pairFor(device.id), '请先解除当前好友绑定', 409);
      const pending = pendingFor(device.id, now);
      if (pending?.id === room.id) return device;
      check(!pending, '请先取消当前配对', 409);
    }
    check(!room.second, '这组配对码已有两台设备加入', 409);
    const name = label(body.name ?? device?.name, 20);
    if (!device) {
      device = { id: bytes(12), name, quiet: 0 };
      db.prepare('INSERT INTO devices (id, token, name) VALUES (?, ?, ?)').run(device.id, hash(token), name);
    } else if (device.name !== name) {
      db.prepare('UPDATE devices SET name = ? WHERE id = ?').run(name, device.id);
      device.name = name;
    }
    db.prepare(room.first ? 'UPDATE pair_codes SET second = ? WHERE id = ?'
      : 'UPDATE pair_codes SET first = ? WHERE id = ?').run(device.id, room.id);
    return device;
  });
}

function confirmPair(id, binding, now) {
  writeTransaction(() => {
    const bound = pairFor(id);
    if (bound && bound.id === binding) return;
    const room = pendingFor(id, now);
    check(room?.id === binding && room?.second, '配对已变化，请重新查看', 409);
    check(!pairFor(room.first) && !pairFor(room.second), '已有设备绑定了好友', 409);
    const first = room.first === id;
    if (first ? room.second_confirmed : room.first_confirmed) {
      db.prepare('INSERT INTO pairs (id, owner, guest, expires, active) VALUES (?, ?, ?, ?, 1)')
        .run(room.id, room.first, room.second, room.expires);
      db.prepare('DELETE FROM pair_codes WHERE id = ?').run(room.id);
    } else {
      db.prepare(first ? 'UPDATE pair_codes SET first_confirmed = 1 WHERE id = ?'
        : 'UPDATE pair_codes SET second_confirmed = 1 WHERE id = ?').run(room.id);
    }
  });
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

function availableActions(visit) {
  const guest = presence.get(visit.from);
  const host = presence.get(visit.to);
  if (!guest?.visitActions || !host?.visitActions) return [];
  return [...playDuration.keys()].filter(motion => guest.supportedActions.includes(motion)
    && host.supportedActions.includes(motion)
    && (visit.character !== host.character || !affection.has(motion)));
}

function canPlay(visit) {
  return availableActions(visit).length > 0;
}

function startInteraction(visit, motion, startsAt, initiator) {
  visit.interaction = {
    id: bytes(12), motion, host: presence.get(visit.to).character,
    startsAt, endsAt: startsAt + playDuration.get(motion), initiator, arrivalGreeting: !initiator,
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
  const pair = pairFor(device.id);
  const own = { id: device.id, name: device.name, quiet: !!device.quiet };
  const result = { epoch, revision, serverTime: now, own, binding: null, peer: null, visit: null, unread: 0, messages: [], more: false };
  if (!pair) {
    const room = pendingFor(own.id, now);
    if (room) {
      const first = room.first === own.id;
      const other = first ? room.second : room.first;
      result.binding = { id: room.id, phase: room.second ? 'confirm' : 'waiting',
        confirmed: !!(first ? room.first_confirmed : room.second_confirmed) };
      if (other) {
        const peer = db.prepare('SELECT name, quiet FROM devices WHERE id = ?').get(other);
        result.peer = { name: peer.name, quiet: !!peer.quiet, online: presence.has(other) };
      }
    }
    return result;
  }
  const owner = pair.owner === own.id;
  const other = peerId(pair, own.id);
  const peer = db.prepare('SELECT name, quiet FROM devices WHERE id = ?').get(other);
  result.binding = { id: pair.id, owner, phase: 'bound' };
  result.peer = { name: peer.name, quiet: !!peer.quiet, online: presence.has(other) };
  const visit = visitFor(pair, now);
  if (visit) result.visit = {
    ...visit, host: presence.get(visit.to)?.character, canPlay: canPlay(visit), availableActions: availableActions(visit),
    interaction: visit.interaction?.endsAt > now ? visit.interaction : undefined,
  };
  result.unread = db.prepare('SELECT count(*) AS total FROM messages WHERE pair = ? AND sender <> ? AND id > ?')
    .get(pair.id, own.id, owner ? pair.owner_read : pair.guest_read).total;
  Object.assign(result, rows(pair.id));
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
  for (const [ip, info] of claimAttempts) {
    if (info.until <= now) claimAttempts.delete(ip);
  }
  if (db.prepare('DELETE FROM pairs WHERE active = 0 AND expires <= ?').run(now).changes) changed = true;
  if (db.prepare('DELETE FROM pair_codes WHERE expires <= ?').run(now).changes) changed = true;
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
    const token = req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
    if (req.url === '/claim') {
      limitClaims(req, now);
      const device = claimCode(token, body, now);
      notify();
      return send(200, snapshot(device, now));
    }
    const device = deviceFor(token);
    check(device, '设备身份无效，请重新连接服务', 401);
    const id = device.id;

    if (req.url === '/sync') {
      check(body.character === '一二' || body.character === '布布', '角色无效');
      check(typeof body.session === 'string' && /^[0-9a-f]{32}$/.test(body.session), '会话无效');
      const pair = pairFor(id);
      if (!pair && !pendingFor(id, now)) return send(200, snapshot(device, now));
      const previous = presence.get(id);
      const visitActions = body.visitActions === true;
      if (body.supportedActions !== undefined) {
        check(Array.isArray(body.supportedActions) && body.supportedActions.length <= 32
          && body.supportedActions.every(action => typeof action === 'string' && action.length <= 40), '互动能力无效');
      }
      const supportedActions = body.supportedActions ?? legacyActions;
      presence.set(id, { until: now + onlineMs, session: body.session, character: body.character,
        visitActions, supportedActions });
      if (previous?.session !== body.session) {
        if (pair) visits.delete(pair.id);
        notify();
      } else if (previous.visitActions !== visitActions || previous.character !== body.character
        || JSON.stringify(previous.supportedActions) !== JSON.stringify(supportedActions)) {
        // A host switching character must not leave a now-ineligible embrace playing.
        const visit = pair && visits.get(pair.id);
        if (visit?.interaction && !availableActions(visit).includes(visit.interaction.motion)) delete visit.interaction;
        notify();
      }
      if (body.epoch === epoch && body.revision === revision) await waitForChange(res);
      const current = db.prepare('SELECT id, name, quiet FROM devices WHERE id = ?').get(id);
      return send(200, snapshot(current, Date.now()));
    }

    const pair = pairFor(id);
    const owner = pair?.owner === id;
    switch (req.url) {
      case '/confirm':
        confirmPair(id, body.binding, now);
        break;
      case '/cancel':
        writeTransaction(() => {
          const room = pendingFor(id, now);
          check(room && room.id === body.binding, '配对已结束', 409);
          db.prepare('DELETE FROM pair_codes WHERE id = ?').run(room.id);
        });
        break;
      case '/unbind':
        check(pair && pair.id === body.binding, '绑定已变化', 409);
        writeTransaction(() => {
          db.prepare('DELETE FROM messages WHERE pair = ?').run(pair.id);
          db.prepare('DELETE FROM pairs WHERE id = ?').run(pair.id);
        });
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
              phase: 'pending', departedAt: now, expires: now + pendingMs });
            break;
          }
          case '/arrive':
            check(visit?.to === id && visit.id === body.visit && visit.phase === 'pending' && !device.quiet,
              '串门请求已结束', 409);
            visit.phase = 'visiting';
            visit.arrivedAt = now;
            if (availableActions(visit).includes('highFive')) startInteraction(visit, 'highFive', now + 2300);
            break;
          case '/play':
            check(visit?.phase === 'visiting' && visit.id === body.visit, '串门已经结束', 409);
            check(canPlay(visit), '双方都需要更新桌宠才能一起玩', 409);
            check(playDuration.has(body.motion), '互动动作无效');
            check(availableActions(visit).includes(body.motion), '当前角色组合或客户端不支持这个互动', 409);
            check(!visit.interaction || visit.interaction.endsAt <= now, '等当前动作结束再玩吧', 409);
            startInteraction(visit, body.motion, now + 230, id === visit.from ? 'guest' : 'host');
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
if (process.argv.length === 2) {
  server.listen(Number(port), '127.0.0.1', () => console.log(`好友服务 http://127.0.0.1:${server.address().port}`));
} else if (process.argv.length === 3 && process.argv[2] === 'issue') {
  try { console.log(JSON.stringify(issueCode())); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
} else {
  console.error('用法：node server/index.mjs [issue]');
  process.exitCode = 2;
}
