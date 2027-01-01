import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
register('./fakes/hooks.mjs', { parentURL: import.meta.url, data: { real: ['crypto'] } });
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
Object.defineProperty(navigator, 'onLine', { value: true, writable: true });
globalThis.addEventListener = () => {};
const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
const fb = await import('./fakes/firebase.mjs');
const wait = ms => new Promise(r => setTimeout(r, ms));
let asked = 0;
sync.setSwitchHandler(async () => { asked++; return true; });
sync.wire();
fb.auth.currentUser.isAnonymous = false;

test('a device bound to the old built-in server keeps its notes and uploads them to the new one', async () => {
  mem.set('npplus.sync-owner', 'uid-on-old-server');
  const note = store.create({ body: '# Old notes\n\nStill here' });
  await store.flush();
  await sync.start();
  for (let i = 0; i < 100 && !fb.listening(); i++) await wait(5);
  await fb.emit([], false);
  await wait(50);
  assert.equal(asked, 0);
  assert.equal(mem.get('npplus.sync-owner'), 'u1');
  assert.match(fb.server.get(note.id).body, /Still here/);
  assert.match(store.notes.get(note.id).body, /Still here/);
});

test('after the move a different account still asks first', async () => {
  mem.set('npplus.sync-owner', 'someone-else');
  await sync.start();
  await wait(30);
  assert.equal(asked, 1);
});

test('a custom Firebase project keeps its binding', async () => {
  mem.delete('npplus.server');
  mem.set('npplus.firebase', JSON.stringify({ apiKey: 'k', projectId: 'my-own-project' }));
  mem.set('npplus.sync-owner', 'someone-else');
  await sync.start();
  await wait(30);
  assert.equal(asked, 2);
  assert.equal(mem.get('npplus.sync-owner'), 'someone-else');
});
