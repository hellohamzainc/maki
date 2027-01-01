import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url);
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; } };
Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
globalThis.addEventListener = () => {};

const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
const fb = await import('./fakes/firebase.mjs');
const { hasConflict } = await import('../js/merge.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const T0 = Date.now() - 60_000;
const rec = (id, body, folder = '') => ({ id, body, folder, pinned: false, color: null, created: T0, updated: T0, rev: 1, deleted: false });

test('turning sync on joins local copies with the account’s notes', async () => {
  const mk = body => store.create({ body }).id;
  const same = mk('# Same\n\nidentical'), longer = mk('# Longer\n\none thing\nanother thing\nadded here'), clash = mk('# Clash\n\nfirst line stays put\nmeet at nine');
  const other = mk('# Ideas\n\nbuild a boat'), twinA = mk('# Notes\n\nshared line here'), only = mk('# Only here\n\nx');
  const events = [], swaps = [];
  store.on((t, p) => t === 'deduped' ? events.push(p) : t === 'replaced' && swaps.push(p));
  await wait(450);
  const cloud = [rec('c1', '# Same\n\nidentical'), rec('c2', '# Longer\n\none thing\nanother thing', 'Work'), rec('c3', '# Clash\n\nfirst line stays put\nmeet at ten'),
    rec('c4', '# Ideas\n\npaint the kitchen'), rec('c5', '# Notes\n\nshared line here\nmore'), rec('c6', '# Notes\n\nshared line here\nless')];
  cloud.forEach(d => fb.server.set(d.id, structuredClone(d)));
  sync.wire();
  sync.start();
  while (!fb.listening()) await wait(5);
  await fb.emit(cloud, false);
  await wait(600);
  for (const id of [same, longer, clash]) assert.equal(store.notes.has(id) || fb.server.has(id), false);
  for (const id of [other, twinA, only]) assert.equal(fb.server.has(id), true, 'kept apart and uploaded');
  assert.equal(store.notes.get('c2').body, '# Longer\n\none thing\nanother thing\nadded here');
  assert.equal(store.notes.get('c2').folder, 'Work');
  assert.equal(fb.server.get('c2').body, store.notes.get('c2').body);
  const c3 = store.notes.get('c3').body;
  assert.ok(hasConflict(c3) && c3.includes('meet at nine') && c3.includes('meet at ten'));
  assert.deepEqual(events, [{ same: 1, joined: 2, conflicts: 1, id: 'c3' }]);
  assert.deepEqual(swaps.map(s => s.to), ['c1', 'c2', 'c3']);
});
