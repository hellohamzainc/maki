import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url);
const mem = new Map();
const ls = { quota: Infinity };
globalThis.localStorage = {
  getItem: k => mem.get(k) ?? null,
  setItem: (k, v) => { if (String(v).length > ls.quota) throw new DOMException('quota (fake)', 'QuotaExceededError'); mem.set(k, String(v)); },
  removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; },
};

const store = await import('../js/store.js');
const disk = await import('./fakes/idb.mjs');
const JOURNAL = 'npplus.journal';
const turns = async (n = 5) => { for (let k = 0; k < n; k++) await new Promise(r => setImmediate(r)); };
const crash = () => store.clear();
const journal = () => JSON.parse(localStorage.getItem(JOURNAL) || '[]');

test('a crash before the debounced write: the journal brings the edits back', async () => {
  const a = store.create({ body: '# A\n\nfirst' });
  await store.flush();
  store.update(a.id, { body: '# A\n\ntyped just before the crash' });
  const b = store.create({ body: '# B\n\nnever reached disk' });
  await turns(1);
  crash();
  const { recovered } = await store.load();
  assert.equal(store.notes.get(a.id).body, '# A\n\ntyped just before the crash');
  assert.equal(store.notes.get(b.id).body, '# B\n\nnever reached disk');
  assert.deepEqual(recovered.map(r => r.id).sort(), [a.id, b.id].sort());
  assert.equal(recovered.find(r => r.id === a.id).before.body, '# A\n\nfirst', 'the prompt can offer the disk version back');
  await store.flush();
  assert.equal(disk.rows.get(b.id).body, '# B\n\nnever reached disk');
  assert.equal(localStorage.getItem(JOURNAL), null, 'journal is cleared once everything is on disk');
});

test('a stale journal entry never overwrites a newer note on disk', async () => {
  const n = store.create({ body: '# Stale\n\nnew' });
  await store.flush();
  localStorage.setItem(JOURNAL, JSON.stringify([{ ...store.plain(n), body: '# Stale\n\nold', updated: n.updated - 1000 }]));
  crash();
  const { recovered } = await store.load();
  assert.equal(store.notes.get(n.id).body, '# Stale\n\nnew');
  assert.equal(recovered.length, 0);
});

test('a corrupt or hostile journal is ignored, not fatal', async () => {
  for (const bad of ['{not json', '"a string"', '{"id":"x"}', JSON.stringify([null, 1, 'x', { id: '../x', body: 'b' }, { id: 'ok', body: 5 }, { __proto__: { body: 'p' }, id: 'pp' }])]) {
    localStorage.setItem(JOURNAL, bad);
    crash();
    const res = await store.load();
    assert.equal(res.recovered.length, 0, bad);
    assert.equal({}.body, undefined);
  }
});

test('localStorage full: the journal gives up quietly and IndexedDB still gets every edit', async () => {
  ls.quota = 10;
  const n = store.create({ body: '# Quota\n\n' + 'x'.repeat(100) });
  await turns(1);
  await store.flush();
  ls.quota = Infinity;
  assert.equal(disk.rows.get(n.id).body, n.body);
});

test('a note too big for localStorage does not take the other notes out of the journal', async () => {
  ls.quota = 400000;
  const small = store.create({ body: '# Small\n\nkeep me' });
  const big = store.create({ body: '# Big\n\n' + 'x'.repeat(600000) });
  await turns(1);
  assert.deepEqual(journal().map(r => r.id), [small.id]);
  ls.quota = Infinity;
  await store.flush();
  assert.equal(disk.rows.get(big.id).body, big.body);
});

test('IndexedDB failing several times in a row: nothing is dropped', async () => {
  const ids = Array.from({ length: 20 }, (_, k) => store.create({ body: `# Fail ${k}` }).id);
  disk.faults.put = 3;
  for (let k = 0; k < 3; k++) { await store.flush(); assert.ok(ids.every(id => store.isDirty(id))); }
  await store.flush();
  assert.ok(ids.every(id => disk.rows.get(id)?.body === store.notes.get(id).body));
  assert.ok(ids.every(id => !store.isDirty(id)));
});

test('purged while its write is in flight: gone from disk afterwards', async () => {
  const n = store.create({ body: '# Doomed' });
  const writing = store.flush();
  store.purge(n.id);
  await writing;
  await store.flush();
  assert.equal(disk.rows.has(n.id), false);
  crash();
  await store.load();
  assert.equal(store.notes.has(n.id), false);
});

test('a failed delete is retried', async () => {
  const n = store.create({ body: '# Delete me' });
  await store.flush();
  disk.faults.del = 1;
  store.purge(n.id);
  await store.flush();
  assert.equal(disk.rows.has(n.id), true);
  await store.flush();
  assert.equal(disk.rows.has(n.id), false);
});

test('every change stamps a strictly newer `updated`, even against a clock from the future', () => {
  const n = store.create({ body: '# Clock' });
  store.adopt({ ...store.plain(n), body: '# Clock\n\nfrom a fast device', updated: Date.now() + 86_400_000 });
  let prev = store.notes.get(n.id).updated;
  for (const op of ['update', 'remove', 'restore', 'update']) {
    op === 'update' ? store.update(n.id, { body: '# Clock\n\n' + Math.random() }) : store[op](n.id);
    const now = store.notes.get(n.id).updated;
    assert.ok(now > prev, `${op} went from ${prev} to ${now}`);
    prev = now;
  }
});

test('clean(): 50,000 random objects never throw and always come out well-formed', () => {
  let s = 42;
  const r = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32);
  const vals = [undefined, null, true, false, 0, -1, 1.5, NaN, Infinity, -Infinity, 1e300, '', 'x', 'a/b', '\u0000', '#fff', 'red;x',
    [], {}, { toString: 1 }, '__proto__', 'x'.repeat(70), 'ok-id_1', Number.MAX_SAFE_INTEGER, -1e20];
  const pick = () => vals[Math.floor(r() * vals.length)];
  for (let k = 0; k < 50000; k++) {
    const o = {};
    for (const f of ['id', 'body', 'pinned', 'color', 'folder', 'created', 'updated', 'rev', 'deleted']) if (r() < 0.8) o[f] = pick();
    if (r() < 0.5) o.id = 'n' + k;
    if (r() < 0.5) o.body = 'b' + k;
    const c = store.clean(o);
    if (!c) continue;
    assert.match(c.id, /^[\w-]{1,64}$/);
    assert.equal(typeof c.body, 'string');
    assert.equal(typeof c.pinned, 'boolean');
    assert.equal(typeof c.deleted, 'boolean');
    assert.ok(c.color === null || /^#?[\w-]{1,24}$/.test(c.color));
    assert.ok(Number.isFinite(c.created) && Number.isFinite(c.updated) && c.updated <= 8.64e15);
    assert.ok(Number.isInteger(c.rev) && c.rev >= 1);
    assert.ok(!/[\u0000-\u001f\\]/.test(c.folder) && c.folder.length <= 200);
  }
});


test('20,000 random operations over 3,000 notes with failing disk: memory, disk and a relaunch all agree with the model', async () => {
  crash();
  disk.rows.clear();
  localStorage.removeItem(JOURNAL);
  let s = 7;
  const r = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32);
  const model = new Map();
  const ids = () => [...model.keys()];
  const any = () => { const a = ids(); return a[Math.floor(r() * a.length)]; };
  for (let k = 0; k < 3000; k++) { const n = store.create({ body: `# N${k}\n\n${k}` }); model.set(n.id, { body: n.body, deleted: false }); }
  for (let step = 0; step < 20000; step++) {
    const x = r(), id = any();
    if (x < 0.45 && id) {
      const body = model.get(id).body + ' ' + step;
      store.update(id, { body });
      model.get(id).body = body;
    } else if (x < 0.55) {
      const n = store.create({ body: `# New ${step}` });
      model.set(n.id, { body: n.body, deleted: false });
    } else if (x < 0.62 && id) { store.remove(id); model.get(id).deleted = true; }
    else if (x < 0.67 && id) { store.restore(id); model.get(id).deleted = false; }
    else if (x < 0.7 && id) { store.purge(id); model.delete(id); }
    else if (x < 0.8) { if (r() < 0.2) disk.faults.put = 1; if (r() < 0.1) disk.faults.del = 1; await store.flush(); }
    else if (x < 0.82) {
      await turns(1);
      crash();
      await store.load();
    }
  }
  disk.faults.put = disk.faults.del = 0;
  await store.flush();
  await store.flush();
  const check = where => {
    assert.equal(store.notes.size, model.size, where + ': note count');
    for (const [id, m] of model) {
      const n = store.notes.get(id);
      assert.ok(n, `${where}: ${id} missing`);
      assert.equal(n.body, m.body, `${where}: ${id} body`);
      assert.equal(n.deleted, m.deleted, `${where}: ${id} deleted`);
    }
  };
  check('memory');
  assert.equal(disk.rows.size, model.size, 'disk: note count');
  for (const [id, m] of model) assert.equal(disk.rows.get(id)?.body, m.body, `disk: ${id}`);
  crash();
  await store.load();
  check('after relaunch');
});

test('a note that starts with an image or video is titled by its alt text, not its Markdown', () => {
  const { titleOf, iconOf } = store;
  const shot = '![Screenshot 2026-10-18 at 12.56.46 PM.png](att:c8f758a96d65ee167ddd6af1.png)';
  assert.equal(titleOf(shot), 'Screenshot 2026-10-18 at 12.56.46 PM');
  assert.equal(titleOf('# \n\n' + shot + '\n\nmore'), 'Screenshot 2026-10-18 at 12.56.46 PM');
  assert.equal(titleOf('# ' + shot), 'Screenshot 2026-10-18 at 12.56.46 PM');
  assert.equal(titleOf('![Screenshot 1.png|240](att:c8f758a96d65ee167ddd6af1.png)'), 'Screenshot 1');
  assert.equal(titleOf('![clip.MOV](att:c8f758a96d65ee167ddd6af1.mov) ![b.png](att:c8f758a96d65ee167ddd6af2.png)'), 'clip');
  assert.equal(titleOf('![](att:c8f758a96d65ee167ddd6af1.png) ![second](att:c8f758a96d65ee167ddd6af2.png)'), 'second');
  assert.equal(titleOf('![IMG_2041.jpeg](https://example.com/a.jpg "t")'), 'IMG_2041');
  assert.equal(titleOf('![Meeting at 12.30](att:c8f758a96d65ee167ddd6af1.png)'), 'Meeting at 12.30');
  assert.equal(titleOf('![a \\] b](att:c8f758a96d65ee167ddd6af1.png)'), 'a ] b');
  assert.equal(titleOf('[report.pdf](att:c8f758a96d65ee167ddd6af1.bin)'), 'report');
  assert.equal(titleOf('![](att:c8f758a96d65ee167ddd6af1.png)\n\nCaption here'), 'Caption here');
  assert.equal(titleOf('![](att:c8f758a96d65ee167ddd6af1.png)'), 'Untitled');
  assert.equal(titleOf('🚀 ![](att:c8f758a96d65ee167ddd6af1.png)\n\nNext'), 'Untitled');
  assert.equal(titleOf('![|240](att:c8f758a96d65ee167ddd6af1.png)'), 'Untitled');
  assert.equal(titleOf('Look ![x](att:c8f758a96d65ee167ddd6af1.png)'), 'Look ![x](att:c8f758a96d65ee167ddd6af1.png)');
  assert.equal(titleOf('[Docs](https://example.com)'), '[Docs](https://example.com)');
  assert.equal(titleOf('# **Bold** _title_ - x'), 'Bold title - x');
  assert.equal(titleOf('🚀 ![Launch.png](att:c8f758a96d65ee167ddd6af1.png)'), 'Launch');
  assert.equal(iconOf('🚀 ![Launch.png](att:c8f758a96d65ee167ddd6af1.png)'), '🚀');
  assert.equal(titleOf('![🚀 Launch.png](att:c8f758a96d65ee167ddd6af1.png)'), 'Launch');
  assert.equal(iconOf('![🚀 Launch.png](att:c8f758a96d65ee167ddd6af1.png)'), '🚀');
  assert.equal(store.mediaTitle('# \n\n' + shot), 'Screenshot 2026-10-18 at 12.56.46 PM');
  assert.equal(store.mediaTitle('# \n\nPlain text\n\n' + shot), '');
  assert.equal(store.mediaTitle('# Real title\n\n' + shot), '');
  const n = store.derive({ body: shot + '\n\n[[Other]] #tag' });
  assert.equal(n.title, 'Screenshot 2026-10-18 at 12.56.46 PM');
  assert.deepEqual([n.links, n.tags], [['Other'], ['tag']]);
});
