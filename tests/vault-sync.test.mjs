import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', { parentURL: import.meta.url, data: { real: ['crypto'] } });
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; } };
Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true, writable: true });
globalThis.addEventListener = () => {};
const keys = new Map();
globalThis.indexedDB = { open() {
  const req = {};
  queueMicrotask(() => {
    const store = { put: (v, k) => keys.set(k, v), delete: k => keys.delete(k), get: k => { const g = {}; queueMicrotask(() => { g.result = keys.get(k); g.onsuccess?.(); }); return g; } };
    req.result = { createObjectStore() {}, close() {}, transaction() { const t = { objectStore: () => store }; setTimeout(() => t.oncomplete?.()); return t; } };
    req.onupgradeneeded?.(); req.onsuccess?.();
  });
  return req;
} };

const vault = await import('../js/crypto.js');
const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
const fb = await import('./fakes/firebase.mjs');
const disk = await import('./fakes/idb.mjs');

const turns = async (n = 40) => { for (let k = 0; k < n; k++) await new Promise(r => setImmediate(r)); };
const settle = async () => { await store.flush(); await turns(); };
const PASS = 'correct horse battery staple';
const SECRET = 'the launch code is 0000';
const leaks = s => s.includes('launch code') || s.includes('Secret plans');
const errors = [];
sync.setReporter((kind, text) => kind === 'err' && errors.push(text));

await vault.setup(PASS);
sync.wire();
sync.start();
while (!fb.listening()) await turns(1);
await fb.emit([], true);
await fb.emit([], false);

const a = store.create({ body: `# Secret plans\n\n${SECRET}\n\n#private [[Other note]]` });
const b = store.create({ body: '# Other note\n\nsomething else' });
await settle();

test('nothing readable reaches IndexedDB, the crash journal or the server', async () => {
  store.update(a.id, { body: store.notes.get(a.id).body + '\n\nunsaved line' });
  await turns(5);
  const journal = localStorage.getItem('npplus.journal') || '';
  assert.ok(journal.length > 0, 'journal written');
  assert.ok(!leaks(journal), 'crash journal holds plaintext');
  await settle();
  for (const row of disk.rows.values()) {
    assert.deepEqual(Object.keys(row).sort(), ['body', 'id', 'updated']);
    assert.ok(row.body.startsWith('np3:') && !leaks(JSON.stringify(row)), 'IndexedDB row holds plaintext');
  }
  for (const doc of fb.server.values()) {
    assert.deepEqual(Object.keys(doc).sort(), ['body', 'id', 'updated'], 'folder, pinned, tags or title reached the server');
    assert.ok(doc.body.startsWith('np3:') && !leaks(JSON.stringify(doc)), 'server doc holds plaintext');
  }
  assert.ok(!leaks([...mem.values()].join('\n')), 'localStorage holds plaintext');
});

test('the merge base kept for a restart is sealed too', async () => {
  store.update(a.id, { body: store.notes.get(a.id).body + '\n\nanother unsynced line' });
  for (let k = 0; k < 5000 && !localStorage.getItem('npplus.bases'); k++) await turns(1);
  const kept = localStorage.getItem('npplus.bases') || '';
  assert.ok(kept.length > 0, 'the base was kept');
  assert.ok(vault.isEnvelope(kept) && !leaks(kept), 'kept base holds plaintext');
  await settle();
  assert.equal(localStorage.getItem('npplus.bases'), null, 'kept after the note reached the server');
});

test('ciphertext sizes are padded: a one-line and a 200-character note look the same', async () => {
  const short = await vault.encryptNote({ id: 'p1', body: 'x', updated: 1 });
  const long = await vault.encryptNote({ id: 'p1', body: 'x'.repeat(200), updated: 1 });
  assert.equal(short.body.length, long.body.length);
});

test('server injects a plaintext note: refused', async () => {
  errors.length = 0;
  await fb.emit([{ id: 'inject1', body: '# Pwned\n\n<img src=x onerror=alert(1)>', updated: Date.now() + 1 }], false);
  await turns();
  assert.equal(store.notes.has('inject1'), false);
  assert.match(errors.join(), /could not be opened/);
});

test('server overwrites a note with plaintext: refused, the note is untouched', async () => {
  const before = store.notes.get(a.id).body;
  await fb.emit([{ id: a.id, body: 'replaced by the server', updated: Date.now() + 1e6 }], false);
  await turns();
  assert.equal(store.notes.get(a.id).body, before);
});

test('server sends a legacy body-only envelope: refused (no downgrade)', async () => {
  const legacy = { id: a.id, body: 'np2:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', updated: Date.now() + 1e6 };
  const before = store.notes.get(a.id).body;
  await fb.emit([legacy], false);
  await turns();
  assert.equal(store.notes.get(a.id).body, before);
});

test('server moves note A’s ciphertext into note B’s slot: refused (AAD binds the id)', async () => {
  const before = store.notes.get(b.id).body;
  await fb.emit([{ ...fb.server.get(a.id), id: b.id, updated: Date.now() + 1e6 }], false);
  await turns();
  assert.equal(store.notes.get(b.id).body, before);
});

test('server flips one bit of a ciphertext: refused', async () => {
  const doc = fb.server.get(a.id);
  const at = doc.body.length - 10;
  const flipped = doc.body.slice(0, at) + (doc.body[at] === 'A' ? 'B' : 'A') + doc.body.slice(at + 1);
  const before = store.notes.get(a.id).body;
  await fb.emit([{ ...doc, body: flipped, updated: Date.now() + 1e6 }], false);
  await turns();
  assert.equal(store.notes.get(a.id).body, before);
});

test('server replays an older sealed version with a fresh outer timestamp: not rolled back', async () => {
  const old = structuredClone(fb.server.get(a.id));
  store.update(a.id, { body: store.notes.get(a.id).body + '\n\nnewer line' });
  await settle();
  const current = store.notes.get(a.id).body;
  await fb.emit([{ ...old, updated: Date.now() + 1e9 }], false);
  await turns();
  assert.equal(store.notes.get(a.id).body, current);
});

test('the same replay while an edit here is unpushed: merged against, it would delete what was added since', async () => {
  const old = structuredClone(fb.server.get(a.id));
  store.update(a.id, { body: store.notes.get(a.id).body + '\n\nadded after' });
  await settle();
  store.update(a.id, { body: 'typed at the top\n' + store.notes.get(a.id).body });
  const current = store.notes.get(a.id).body;
  await fb.emit([{ ...old, updated: Date.now() + 2e9 }], false);
  await turns();
  assert.equal(store.notes.get(a.id).body, current);
});

test('a note sealed under another key is left alone, not destroyed', async () => {
  const other = await (async () => {
    const saved = localStorage.getItem('npplus.enc');
    localStorage.removeItem('npplus.enc');
    vault.lock();
    await vault.setup('some other passphrase');
    const rec = await vault.encryptNote({ id: b.id, body: 'foreign', updated: Date.now() + 1e6 });
    vault.lock();
    localStorage.setItem('npplus.enc', saved);
    assert.equal(await vault.unlock(PASS), true);
    return rec;
  })();
  const before = store.notes.get(b.id).body;
  await fb.emit([other], false);
  await turns();
  assert.equal(store.notes.get(b.id).body, before);
});

test('locked with an edit not yet on disk: nothing is written while locked, and the edit lands after unlock', async () => {
  const writes = disk.writes.length;
  store.update(b.id, { body: '# Other note\n\nedited right before the lock' });
  vault.lock();
  await store.flush();
  assert.equal(disk.writes.length, writes, 'something was written while locked');
  assert.ok(store.isDirty(b.id), 'the edit was dropped from the dirty set');
  assert.equal(await vault.unlock(PASS), true);
  await settle();
  const row = disk.rows.get(b.id);
  assert.equal((await vault.decryptNote(row)).body, '# Other note\n\nedited right before the lock');
});

test('the rows cannot be read back without the passphrase', async () => {
  vault.lock();
  await assert.rejects(() => vault.decryptNote(disk.rows.get(a.id)));
  assert.equal(await vault.unlock('correct horse battery stapler'), false);
  assert.equal(await vault.unlock(PASS), true);
});

test('vault metadata wiped from localStorage: encrypted rows are not opened as editable notes', async () => {
  await settle();
  const saved = localStorage.getItem('npplus.enc');
  localStorage.removeItem('npplus.enc');
  vault.lock();
  store.clear();
  const { sealed } = await store.load();
  try {
    assert.equal(store.notes.size, 0, 'ciphertext showed up as notes (editing one would destroy it)');
    assert.ok(sealed >= 2);
    await store.flush();
    assert.ok([...disk.rows.values()].every(r => r.body.startsWith('np3:')), 'an encrypted row was overwritten');
  } finally {
    localStorage.setItem('npplus.enc', saved);
    await vault.unlock(PASS);
    store.clear();
    await store.load();
  }
  assert.ok(store.notes.get(a.id).body.includes(SECRET), 'restoring the metadata opens them again');
});
