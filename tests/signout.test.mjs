import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
register('./fakes/hooks.mjs', { parentURL: import.meta.url, data: { real: ['crypto'] } });
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k,v) => mem.set(k,v), removeItem: k => mem.delete(k) };
Object.defineProperty(navigator, 'onLine', { value: true, writable: true });
globalThis.addEventListener = () => {};
const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
const vault = await import('../js/crypto.js');
const fb = await import('./fakes/firebase.mjs');
const wait = ms => new Promise(r => setTimeout(r, ms));
async function connect() {
  await sync.start();
  for (let i = 0; i < 100 && !fb.listening(); i++) await wait(5);
  assert.ok(fb.listening());
  await fb.emit([...fb.server.values()], false);
  await store.flush();
}
test('desktop sign-out retains local notes and reconnect joins an imported copy only once', async () => {
  fb.auth.currentUser.isAnonymous = false;
  const note = store.create({ body: '# Saved\n\nFrom a folder' });
  await store.flush();
  await connect();
  await sync.signOut();
  assert.equal(store.notes.get(note.id).body, note.body);
  await wait(20);
  store.create({ body: note.body });
  await store.flush();
  fb.auth.currentUser = { uid: 'u1', isAnonymous: false };
  await connect();
  assert.equal(store.notes.size, 1);
  assert.equal(fb.server.size, 1);
  assert.ok(store.notes.has(note.id));
});

test('browser refuses offline, missing, changed or unconfirmed copies and verifies encrypted data', async () => {
  const note = [...store.notes.values()][0];
  await sync.verifyBrowserCopy();
  navigator.onLine = false;
  await assert.rejects(sync.verifyBrowserCopy());
  navigator.onLine = true;
  fb.server.delete(note.id);
  await assert.rejects(sync.verifyBrowserCopy());
  fb.server.set(note.id, { ...store.plain(note), body: 'different' });
  await assert.rejects(sync.verifyBrowserCopy());
  await vault.setup('many independent words for testing');
  fb.server.set(note.id, await vault.encryptNote(store.plain(note)));
  await assert.rejects(sync.verifyBrowserCopy());
  fb.auth.vault = vault.syncDescriptor();
  await sync.verifyBrowserCopy();
  let marked = false;
  await sync.signOutBrowser(() => { marked = true; });
  assert.equal(marked, true);
  assert.equal(fb.auth.currentUser, null);
  assert.equal(fb.server.size, 1);
});
