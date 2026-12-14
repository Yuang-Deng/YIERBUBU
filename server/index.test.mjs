import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';

const id = () => randomBytes(16).toString('hex');

const exec = promisify(execFile);
const serverPath = fileURLToPath(new URL('./index.mjs', import.meta.url));

async function withServer(run) {
  const temp = await mkdtemp(join(tmpdir(), 'yierbubu-test-'));
  const db = join(temp, 'test.sqlite');
  const env = { ...process.env, YIERBUBU_PORT: '0', YIERBUBU_DB: db };
  let child;
  let base;
  async function start() {
    child = spawn(process.execPath, [serverPath], {
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    base = await Promise.race([
      once(child.stdout, 'data').then(([output]) => {
        const url = output.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
        assert.ok(url, 'server reports its listening endpoint');
        return url;
      }),
      once(child, 'exit').then(([code]) => { throw new Error(`server exited at startup (${code})`); }),
    ]);
  }
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode) return;
    child.kill();
    await once(child, 'exit');
  }
  async function response(path, token, body) {
    const request = await fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
    });
    return { status: request.status, result: await request.json() };
  }
  async function request(path, token, body, status = 200) {
    const reply = await response(path, token, body);
    assert.equal(reply.status, status, `${path}: ${JSON.stringify(reply.result)}`);
    return reply.result;
  }
  const issue = async () => JSON.parse((await exec(process.execPath, [serverPath, 'issue'], { env })).stdout);
  const sync = (token, session = id(), character = '一二', visitActions = true) =>
    request('/sync', token, { session, character, visitActions });
  const claim = (token, code, name, status = 200) => request('/claim', token, { code, name }, status);
  async function pair(code, a = id() + id(), b = id() + id()) {
    const first = await claim(a, code, '一二');
    await claim(b, code, '布布');
    assert.equal((await request('/confirm', a, { binding: first.binding.id })).binding.phase, 'confirm');
    assert.equal((await request('/confirm', b, { binding: first.binding.id })).binding.phase, 'bound');
    return { a, b, binding: first.binding.id };
  }
  try {
    await start();
    return await run({ db, start, stop, issue, request, response, claim, sync, pair });
  } finally {
    await stop();
    await rm(temp, { recursive: true, force: true });
  }
}

test('a single code reserves exactly two seats and needs two confirmations', () => withServer(async ({
  db, start, stop, issue, request, response, claim, sync,
}) => {
  const a = id() + id();
  const b = id() + id();
  const c = id() + id();
  await request('/register', null, { name: '其他设备' }, 401);
  await claim(a, id(), '一二', 404);
  const { code, remaining } = await issue();
  assert.equal(remaining, 9);
  const first = await claim(a, code, '一二');
  assert.equal(first.binding.phase, 'waiting');
  assert.equal((await claim(a, code, '一二')).binding.phase, 'waiting');
  const contestants = await Promise.all([b, c].map((token) => response('/claim', token, { code, name: '布布' })));
  assert.deepEqual(contestants.map(({ status }) => status).sort(), [200, 409]);
  const guest = contestants[0].status === 200 ? b : c;
  const outsider = guest === b ? c : b;
  const binding = first.binding.id;
  await request('/confirm', outsider, { binding }, 401);
  await stop();
  await start();
  assert.equal((await sync(a)).peer.name, '布布');
  assert.equal((await request('/confirm', a, { binding })).binding.confirmed, true);
  assert.equal((await request('/confirm', a, { binding })).binding.phase, 'confirm');
  assert.equal((await sync(guest)).binding.confirmed, false);
  assert.equal((await request('/confirm', guest, { binding })).binding.phase, 'bound');
  assert.equal((await sync(a)).binding.phase, 'bound');
  await claim(outsider, code, '其他设备', 404);

  await request('/unbind', a, { binding });
  assert.equal((await sync(guest)).binding, null);
  const next = await issue();
  assert.equal(next.remaining, 9);
  const pending = await claim(a, next.code, '一二');
  await claim(guest, next.code, '布布');
  await request('/cancel', guest, { binding: pending.binding.id });
  assert.equal((await sync(a)).binding, null);
  await claim(outsider, next.code, '其他设备', 404);
  const expiring = await issue();
  const expiringClaim = await claim(a, expiring.code, '一二');
  const store = new DatabaseSync(db);
  store.prepare('UPDATE pair_codes SET expires = ? WHERE id = ?').run(Date.now() - 1, expiringClaim.binding.id);
  store.close();
  await claim(guest, expiring.code, '布布', 404);
  assert.equal((await sync(a)).binding, null);
  assert.equal((await issue()).remaining, 9);
}));

test('ten groups support twenty connected devices, mixed activity and reconnects', () => withServer(async ({
  issue, pair, request, sync,
}) => {
  const codes = await Promise.all(Array.from({ length: 10 }, () => issue()));
  await assert.rejects(issue(), /10 组配对名额已满/);
  const groups = await Promise.all(codes.map(({ code }) => pair(code)));
  await assert.rejects(issue(), /10 组配对名额已满/);
  const sessions = groups.map(group => ({ ...group, first: id(), second: id(), revision: 0, epoch: '' }));
  await Promise.all(sessions.flatMap(g => [sync(g.a, g.first), sync(g.b, g.second, '布布')]));
  await Promise.all(sessions.map(async ({ a, b, binding, second }) => {
    const state = await sync(b, second, '布布');
    assert.equal(state.peer.online, true);
    const wake = request('/sync', b, { session: second, character: '布布',
      visitActions: true, revision: state.revision, epoch: state.epoch });
    await request('/message', a, { binding, request: id(), kind: 'text', body: '联机消息' });
    await wake;
    const visit = (await request('/visit', a, { binding })).visit;
    await request('/arrive', b, { binding, visit: visit.id });
    assert.equal((await sync(b, second, '布布')).visit.interaction.motion, 'highFive');
    const refreshed = await sync(a);
    assert.equal(refreshed.visit, null);
    assert.equal(refreshed.messages.at(-1).body, '联机消息');
  }));
}));

test('private binding, visits and durable delivery over HTTP', () => withServer(async ({
  start, stop, issue, pair, claim, request, sync,
}) => {
  const { a: alice, b: bob, binding } = await pair((await issue()).code);
  const other = id() + id();
  await claim(other, (await issue()).code, '其他设备');
  await request('/history', other, { binding, before: Number.MAX_SAFE_INTEGER }, 409);

  const aSession = id();
  const bSession = id();
  const ownA = await sync(alice, aSession);
  await sync(bob, bSession, '布布');
  await request('/quiet', bob, { enabled: true });
  await request('/visit', alice, { binding }, 409);
  await request('/quiet', bob, { enabled: false });
  const visit = (await request('/visit', alice, { binding })).visit;
  assert.equal(visit.phase, 'pending');
  assert.equal(visit.from, ownA.own.id);
  await request('/visit', bob, { binding }, 409);
  await request('/arrive', alice, { binding, visit: visit.id }, 409);
  const arrived = await request('/arrive', bob, { binding, visit: visit.id });
  assert.equal(arrived.visit.phase, 'visiting');
  const greeting = arrived.visit.interaction;
  assert.equal(greeting.motion, 'highFive');
  assert.equal(greeting.arrivalGreeting, true);
  assert.equal(greeting.host, '布布');
  assert.ok(greeting.startsAt > arrived.serverTime);
  assert.deepEqual((await sync(alice, aSession)).visit.interaction, greeting);
  await request('/play', other, { binding, visit: visit.id, motion: 'hug' }, 409);
  await request('/play', alice, { binding, visit: visit.id, motion: 'hug' }, 409);
  await wait(greeting.endsAt - arrived.serverTime + 25);
  assert.equal((await sync(bob, bSession, '布布')).visit.interaction, undefined);
  await request('/play', bob, { binding, visit: visit.id, motion: 'invalid' }, 400);
  const hug = (await request('/play', alice, { binding, visit: visit.id, motion: 'hug' })).visit.interaction;
  assert.equal(hug.motion, 'hug');
  assert.equal(hug.arrivalGreeting, false);
  assert.deepEqual((await sync(bob, bSession, '布布')).visit.interaction, hug);
  await request('/play', bob, { binding, visit: visit.id, motion: 'milkTea' }, 409);
  assert.equal((await request('/return', bob, { binding, visit: visit.id })).visit, null);
  await request('/play', alice, { binding, visit: visit.id, motion: 'milkTea' }, 409);

  // An existing client can still visit, and neither side starts an interaction it can't show.
  await sync(bob, bSession, '布布', false);
  const legacy = (await request('/visit', alice, { binding })).visit;
  const legacyArrival = (await request('/arrive', bob, { binding, visit: legacy.id })).visit;
  assert.equal(legacyArrival.canPlay, false);
  assert.equal(legacyArrival.interaction, undefined);
  await request('/play', alice, { binding, visit: legacy.id, motion: 'milkTea' }, 409);
  await request('/return', bob, { binding, visit: legacy.id });
  await sync(bob, bSession, '布布');
  const more = (await request('/visit', alice, { binding })).visit;
  await request('/arrive', bob, { binding, visit: more.id });
  assert.equal((await sync(alice)).visit, null, 'a restarted client ends its visit');

  await stop();
  await start();
  const a = await sync(alice);
  assert.equal(a.peer.online, false);
  const message = { binding, request: id(), kind: 'text', body: '离线留言' };
  await request('/message', alice, message);
  await request('/message', alice, message);
  await request('/message', alice, { ...message, body: '变更内容' }, 409);
  await request('/message', alice, { binding, request: id(), kind: 'gift', body: 'tea' });
  await stop();
  await start();
  const inbox = await sync(bob);
  assert.deepEqual(inbox.messages.map((m) => [m.kind, m.body]), [['text', '离线留言'], ['gift', 'tea']]);
  assert.equal(inbox.unread, 2);
  assert.equal((await request('/read', bob, { binding, through: inbox.messages.at(-1).id })).unread, 0);
  await request('/unbind', bob, { binding });
  await request('/history', alice, { binding, before: Number.MAX_SAFE_INTEGER }, 409);
  assert.equal((await sync(alice)).binding, null);
}));

test('ordinary actions work for every pair; affection requires different characters and shared support', () => withServer(async ({
  issue, pair, request, sync,
}) => {
  const { a, b, binding } = await pair((await issue()).code);
  const aSession = id();
  const bSession = id();
  const ordinary = ['highFive', 'wave', 'milkTea', 'petCat', 'chase', 'cookie', 'bubbles', 'dance', 'photo'];
  const affection = ['hug', 'snuggle', 'carry', 'ride', 'bath', 'pat', 'kiss'];
  const actions = [...ordinary, ...affection];
  const presence = (token, session, character, supportedActions = actions) =>
    request('/sync', token, { session, character, visitActions: true, supportedActions });
  for (const [guest, host] of [['一二', '一二'], ['布布', '布布'], ['一二', '布布'], ['布布', '一二']]) {
    await presence(a, aSession, guest);
    await presence(b, bSession, host);
    const visit = (await request('/visit', a, { binding })).visit;
    const arrival = await request('/arrive', b, { binding, visit: visit.id });
    assert.equal(arrival.visit.host, host);
    assert.equal(arrival.visit.character, guest);
    assert.ok(arrival.visit.arrivedAt >= visit.departedAt);
    assert.deepEqual(arrival.visit.availableActions, guest === host ? ordinary : actions);
    assert.deepEqual((await presence(a, aSession, guest)).visit.availableActions, arrival.visit.availableActions);
    await wait(arrival.visit.interaction.endsAt - arrival.serverTime + 25);
    if (guest === host) {
      for (const motion of affection) {
        await request('/play', a, { binding, visit: visit.id, motion }, 409);
      }
    }
    assert.equal((await presence(a, aSession, guest)).visit.host, host);
    const motion = guest === host ? 'chase' : 'carry';
    const interaction = (await request('/play', b, { binding, visit: visit.id, motion, initiator: 'guest' })).visit.interaction;
    assert.equal(interaction.motion, motion);
    assert.equal(interaction.initiator, 'host');
    assert.equal(interaction.host, host);
    assert.deepEqual((await presence(a, aSession, guest)).visit.interaction, interaction);
    await request('/play', a, { binding, visit: visit.id, motion: 'dance' }, 409);
    await request('/return', a, { binding, visit: visit.id });
  }

  await presence(a, aSession, '一二');
  await presence(b, bSession, '布布');
  const visit = (await request('/visit', a, { binding })).visit;
  const arrival = await request('/arrive', b, { binding, visit: visit.id });
  await wait(arrival.visit.interaction.endsAt - arrival.serverTime + 25);
  const snuggle = (await request('/play', a, { binding, visit: visit.id, motion: 'snuggle' })).visit.interaction;
  assert.equal(snuggle.motion, 'snuggle');
  assert.equal(snuggle.initiator, 'guest');
  const changed = await presence(b, bSession, '一二');
  assert.equal(changed.visit.interaction, undefined, 'switching to the same character ends affection');
  assert.deepEqual(changed.visit.availableActions, ordinary);
  await request('/play', b, { binding, visit: visit.id, motion: 'hug' }, 409);
  const wave = (await request('/play', b, { binding, visit: visit.id, motion: 'wave' })).visit.interaction;
  assert.equal(wave.motion, 'wave');
  await request('/return', a, { binding, visit: visit.id });

  const previous = ['highFive', 'wave', 'milkTea', 'petCat', 'hug', 'snuggle'];
  await presence(b, bSession, '布布', previous);
  const mixed = (await request('/visit', a, { binding })).visit;
  const mixedArrival = await request('/arrive', b, { binding, visit: mixed.id });
  assert.deepEqual(mixedArrival.visit.availableActions, previous);
  await request('/return', b, { binding, visit: mixed.id });

  // Released clients advertised the original three actions with a boolean.
  await sync(b, bSession, '布布');
  const legacy = (await request('/visit', a, { binding })).visit;
  const legacyArrival = await request('/arrive', b, { binding, visit: legacy.id });
  assert.deepEqual(legacyArrival.visit.availableActions, ['highFive', 'milkTea', 'hug']);
  for (const motion of ['wave', 'petCat', 'snuggle']) {
    await request('/play', a, { binding, visit: legacy.id, motion }, 409);
  }
  await request('/sync', a, { session: aSession, character: '一二', visitActions: true, supportedActions: 'petCat' }, 400);
  await request('/return', a, { binding, visit: legacy.id });
  await presence(b, bSession, '布布', ['petCat']);
  const limited = (await request('/visit', a, { binding })).visit;
  const limitedArrival = (await request('/arrive', b, { binding, visit: limited.id })).visit;
  assert.deepEqual(limitedArrival.availableActions, ['petCat']);
  assert.equal(limitedArrival.interaction, undefined, 'automatic greetings respect shared support');
  assert.equal((await request('/play', a, { binding, visit: limited.id, motion: 'petCat' })).visit.interaction.motion, 'petCat');
}));
