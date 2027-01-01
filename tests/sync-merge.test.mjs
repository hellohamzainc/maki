import { register } from 'node:module';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url);
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; } };
Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
globalThis.addEventListener = () => {};

const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
const fb = await import('./fakes/firebase.mjs');
const { END, marker } = await import('../js/merge.js');
const bare = t => t.split('\n').map(l => (marker(l) ? '<' + marker(l).role + '>' : l)).join('\n');
const serve = docs => (docs.forEach(d => fb.server.set(d.id, structuredClone(d))), fb.emit(docs, false));
const wait = ms => new Promise(r => setTimeout(r, ms));
const merged = [], merging = [];
store.on((t, p) => t === 'merged' ? merged.push(p) : t === 'merging' && merging.push(p));

const T0 = Date.now() - 60_000;
const rec = (id, body, updated, extra = {}) => ({ id, body, pinned: false, color: null, created: T0, updated, rev: 1, deleted: false, ...extra });
const base = '# Trip\n\n- passport\n- charger\n\nLeave at 9.';

before(async () => {
  for (const id of ['a', 'b', 'c']) store.adopt(rec(id, base, T0));
  await wait(450);
  sync.wire();
  sync.start();
  while (!fb.listening()) await wait(5);
  await fb.emit(['a', 'b', 'c'].map(id => rec(id, base, T0)), true);
});

test('before the server answers, an offline edit is not pushed over it', async () => {
  store.update('a', { body: base.replace('- passport', '- passport\n- tickets') });
  store.update('b', { body: base.replace('Leave at 9.', 'Leave at 8.') });
  store.update('c', { body: base.replace('- charger', '- phone charger') });
  await wait(450);
  assert.equal(fb.server.size, 0);
});

test('server answers: both-edited notes merge, untouched-remotely ones push', async () => {
  const later = Date.now() + 5;
  await serve([
    rec('a', base.replace('Leave at 9.', 'Leave at 9. Taxi booked.'), later),
    rec('b', base.replace('Leave at 9.', 'Leave at 10.'), later),
  ]);
  await wait(450);
  assert.equal(store.notes.get('a').body, '# Trip\n\n- passport\n- tickets\n- charger\n\nLeave at 9. Taxi booked.');
  assert.equal(bare(store.notes.get('b').body), '# Trip\n\n- passport\n- charger\n\n<start>\n\nLeave at 8.\n\n<mid>\n\nLeave at 10.\n\n<end>');
  assert.ok(store.notes.get('b').body.endsWith(END));
  assert.deepEqual(merging.filter(m => m.mine.id === 'b').map(m => [m.mine.body, m.theirs.body]), [[base.replace('Leave at 9.', 'Leave at 8.'), base.replace('Leave at 9.', 'Leave at 10.')]]);
  assert.deepEqual(merged.map(m => [m.id, m.conflicts]), [['a', 0], ['b', 1]]);
  assert.equal(merged[1].mine, base.replace('Leave at 9.', 'Leave at 8.'));
  for (const id of ['a', 'b', 'c']) assert.equal(fb.server.get(id)?.body, store.notes.get(id).body, id + ' on the server');
  assert.equal([...store.notes.values()].filter(n => n.title.includes('conflicted copy')).length, 0);
});

test('edited here, deleted there: the edit is kept and undeletes it', async () => {
  store.update('c', { body: store.notes.get('c').body + '\n\nsnacks' });
  await serve([rec('c', base, Date.now() + 5, { deleted: true })]);
  await wait(450);
  assert.equal(store.notes.get('c').deleted, false);
  assert.ok(store.notes.get('c').body.endsWith('snacks'));
  assert.equal(fb.server.get('c').deleted, false);
});

test('deleted here, edited there: it comes back with their edit', async () => {
  store.remove('a');
  await serve([rec('a', 'edited elsewhere', Date.now() + 5)]);
  await wait(450);
  assert.equal(store.notes.get('a').deleted, false);
  assert.equal(store.notes.get('a').body, 'edited elsewhere');
});

test('a plain remote edit is taken as is', async () => {
  const b = store.notes.get('b');
  await serve([rec('b', 'clean from elsewhere', b.updated + 10)]);
  assert.equal(store.notes.get('b').body, 'clean from elsewhere');
  assert.equal(merged.length, 2);
});

test('no common version known: both versions in the note as a conflict, no copy', async () => {
  const n = store.create({ body: '# Fresh\n\nmine' });
  const notes = store.notes.size;
  await serve([rec(n.id, '# Fresh\n\ntheirs', Date.now() + 5)]);
  assert.equal(bare(store.notes.get(n.id).body), '# Fresh\n\n<start>\n\nmine\n\n<mid>\n\ntheirs\n\n<end>');
  assert.equal(store.notes.size, notes);
});

test('a pin or folder move on one side survives a text edit on the other', async () => {
  const n = store.create({ body: '# Meta\n\none\n\ntwo' });
  await wait(450);
  const was = fb.server.get(n.id);
  assert.ok(was);
  store.update(n.id, { body: '# Meta\n\none here\n\ntwo', pinned: true });
  await serve([{ ...was, body: '# Meta\n\none\n\ntwo there', folder: 'Work', color: 'blue', updated: Date.now() + 5 }]);
  await wait(450);
  const got = store.notes.get(n.id);
  assert.equal(got.body, '# Meta\n\none here\n\ntwo there');
  assert.deepEqual([got.pinned, got.folder, got.color], [true, 'Work', 'blue']);
  assert.deepEqual([fb.server.get(n.id).pinned, fb.server.get(n.id).folder], [true, 'Work']);
});

test('both changed the folder: the newer edit wins', async () => {
  const n = store.create({ body: '# Moves\n\nx', folder: 'A' });
  await wait(450);
  const was = fb.server.get(n.id);
  store.update(n.id, { body: '# Moves\n\nx here', folder: 'Mine' });
  await serve([{ ...was, body: '# Moves\n\nx\n\nthere', folder: 'Theirs', updated: Date.now() + 60_000 }]);
  await wait(450);
  assert.equal(store.notes.get(n.id).folder, 'Theirs');
});

test('a move, pin, archive or trash made here reaches the server without looking like an edit', async () => {
  const n = store.create({ body: '# Keep\n\nx' });
  await wait(450);
  const at = store.notes.get(n.id).updated;
  store.update(n.id, { folder: 'Daily' }, { keep: true });
  store.update(n.id, { pinned: true }, { keep: true });
  store.setMeta(n.id, { archived: true });
  await wait(450);
  const s = fb.server.get(n.id);
  assert.deepEqual([s.folder, s.pinned, s.color, s.updated], ['Daily', true, 'archived', at + 3]);
  store.remove(n.id);
  await wait(450);
  assert.equal(fb.server.get(n.id).deleted, true);
});

test('archive, label, trash and a move made on another device land here', async () => {
  const n = store.create({ body: '# There\n\ny' });
  await wait(450);
  const was = fb.server.get(n.id);
  await serve([{ ...was, folder: 'Work', color: 'red-archived', pinned: true, updated: was.updated + 1 }]);
  await wait(450);
  const got = store.notes.get(n.id);
  assert.deepEqual([got.folder, store.meta(got).archived, store.meta(got).label, got.pinned], ['Work', true, 'red', true]);
  await serve([{ ...fb.server.get(n.id), deleted: true, updated: got.updated + 1 }]);
  await wait(450);
  assert.equal(store.notes.get(n.id).deleted, true);
});

test('deleted forever while its move to trash is still being pushed: the tombstone wins', async () => {
  const n = store.create({ body: '# Gone\n\nz' });
  await wait(450);
  let once = true;
  fb.faults.race = async () => { if (!once) return; once = false; store.purge(n.id); await wait(450); };
  store.remove(n.id);
  await wait(1200);
  fb.faults.race = null;
  const s = fb.server.get(n.id);
  assert.deepEqual([s.deleted, s.body], [true, '']);
  assert.equal(store.notes.has(n.id), false);
});
