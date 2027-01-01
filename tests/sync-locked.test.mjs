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
const vault = await import('../js/crypto.js');
const fb = await import('./fakes/firebase.mjs');
const wait = ms => new Promise(r => setTimeout(r, ms));
sync.wire();
const states = [];
sync.setReporter((...a) => states.push(a.flat().map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')));

test('an edit to a note another device encrypted stays waiting and never shows as synced', async () => {
  fb.auth.currentUser.isAnonymous = false;
  const note = store.create({ body: '# Shared\n\nFirst' });
  const other = store.create({ body: '# Other\n\nFirst' });
  await store.flush();
  await sync.start();
  for (let i = 0; i < 100 && !fb.listening(); i++) await wait(5);
  await fb.emit([], false);
  await store.flush();
  await wait(50);
  assert.equal(fb.server.size, 2);
  assert.equal(sync.info().pending, 0);

  const sealed = { ...fb.server.get(note.id), updated: Date.now() + 5, body: 'np3:AAAAAAAAAAAAAAAA:' + 'A'.repeat(64) };
  assert.ok(vault.noteLooksEncrypted(sealed));
  fb.server.set(note.id, sealed);
  states.length = 0;
  const tries = fb.commits.length;
  store.update(note.id, { body: '# Shared\n\nFirst\n\nLate edit' });
  store.update(other.id, { body: '# Other\n\nSecond' });
  await store.flush();
  await wait(100);

  assert.equal(sync.info().pending, 1);
  assert.match(states.at(-1), /Not synced/);
  assert.ok(!states.some(s => /\bSynced\b/.test(s)), states.join('\n'));
  assert.equal(fb.server.get(note.id), sealed);
  assert.match(store.notes.get(note.id).body, /Late edit/);
  assert.match(fb.server.get(other.id).body, /Second/);
  assert.ok(fb.commits.length - tries <= 2, 'does not retry in a loop');
  await assert.rejects(sync.verifyBrowserCopy(), /not confirmed/);
});
