import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import test from 'node:test';

const id = () => randomBytes(16).toString('hex');

test('private binding, visits and durable delivery over HTTP', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'yierbubu-test-'));
  const db = join(temp, 'test.sqlite');
  const accessKey = id();
  let child;
  let base;
  async function start() {
    child = spawn(process.execPath, [new URL('./index.mjs', import.meta.url).pathname], {
      env: { ...process.env, YIERBUBU_PORT: '0', YIERBUBU_DB: db, YIERBUBU_JOIN_KEY: accessKey },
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
  async function request(path, token, body, status = 200) {
    const response = await fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, `${path}: ${JSON.stringify(result)}`);
    return result;
  }
  const register = async (name) => (await request('/register', null, { name, accessKey }, 201)).token;
  const sync = (token, session = id(), character = '一二', visitActions = true) =>
    request('/sync', token, { session, character, visitActions });

  try {
    await start();
    await request('/register', null, { name: '陌生设备', accessKey: 'wrong' }, 403);
    const alice = await register('一二');
    const bob = await register('布布');
    const other = await register('其他设备');
    const invite = (await request('/invite', alice, {})).binding;
    await request('/join', bob, { code: invite.code });
    await request('/confirm', bob, { binding: invite.id }, 409);
    await request('/confirm', alice, { binding: invite.id });
    const binding = invite.id;
    await request('/history', other, { binding, before: Number.MAX_SAFE_INTEGER }, 409);
    await request('/join', other, { code: invite.code }, 404);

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
  } finally {
    await stop();
    await rm(temp, { recursive: true, force: true });
  }
});
