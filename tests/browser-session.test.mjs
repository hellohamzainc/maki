import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as session from '../js/browser-session.js';

const storage = () => Object.create({
  getItem(k) { return this[k] ?? null; },
  setItem(k, v) { this[k] = v; },
  removeItem(k) { delete this[k]; },
});
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
const deleted = [];
let blocked = true;
globalThis.indexedDB = { deleteDatabase(name) {
  deleted.push(name);
  const request = {};
  queueMicrotask(() => blocked ? request.onblocked() : request.onsuccess());
  return request;
} };
globalThis.caches = { delete: async name => deleted.push(name) };

test('browser cleanup retries failures and removes only Natino data, retaining custom Firebase config', async () => {
  localStorage.setItem('npplus.firebase', 'project');
  localStorage.setItem('npplus.enc-passkeys', 'secret');
  localStorage.setItem('npplus.first-sync.u1', '1');
  localStorage.setItem('other', 'untouched');
  sessionStorage.setItem('npplus.joined', '1');
  await session.finishCleanup();
  assert.deepEqual(deleted, []);
  session.beginCleanup();
  await assert.rejects(session.finishCleanup(async () => { throw Error('offline'); }), /offline/);
  assert.deepEqual(deleted, []);
  await assert.rejects(session.finishCleanup(async () => {}), /Close other/);
  assert.ok(session.cleaning());
  blocked = false;
  await session.finishCleanup();
  assert.deepEqual([...new Set(deleted)], ['notepad-plus', 'npplus-enc-vault', 'natino-shared']);
  assert.deepEqual({ ...localStorage }, { other: 'untouched', 'npplus.firebase': 'project' });
  assert.deepEqual({ ...sessionStorage }, {});
});

test('another open Natino tab prevents cleanup', async () => {
  let other = true;
  Object.defineProperty(navigator, 'locks', { configurable: true, value: {
    request: async (_, opts, work) => work(opts.ifAvailable && other ? null : {}),
  } });
  await session.enterSession();
  let calls = 0;
  await assert.rejects(session.alone(async () => calls++), /Close other/);
  assert.equal(calls, 0);
  other = false;
  await session.alone(async () => calls++);
  assert.equal(calls, 1);
});

test('a lone tab can sign out although the browser frees its lock a moment later', async () => {
  const held = new Set();
  Object.defineProperty(navigator, 'locks', { configurable: true, value: {
    request: async (_, opts, work) => {
      await null;
      if (opts.ifAvailable && held.size) return work(null);
      const lock = {};
      held.add(lock);
      try { return await work(lock); }
      finally { await new Promise(r => setTimeout(r, 5)); held.delete(lock); }
    },
  } });
  await session.enterSession();
  let calls = 0;
  await session.alone(async () => calls++);
  assert.equal(calls, 1);
  held.add('another tab');
  await assert.rejects(session.alone(async () => calls++), /Close other/);
  assert.equal(calls, 1);
});
