import { register } from 'node:module';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url);
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
globalThis.addEventListener = () => {};
const store = await import('../js/store.js');
const history = await import('../js/history.js');
const { copies, combine, undoubled } = await import('../js/match.js');
const { hasConflict } = await import('../js/merge.js');

let at = 1000;
const mk = (body, more = {}) => store.create({ body, created: ++at, ...more });
const found = (group) => copies(store.live(), group);
beforeEach(() => [...store.notes.keys()].forEach(store.purge));

test('finds identical, edited and doubled-title copies; the oldest note stays', () => {
  const a = mk('# Plan\n\none thing\ntwo thing'), b = mk('# Plan\n\none thing\ntwo thing'), c = mk('# Plan 2\n\n# Plan\n\none thing\ntwo thing\nthree');
  const [g, ...more] = found();
  assert.equal(more.length, 0);
  assert.equal(g.into, a);
  assert.deepEqual(g.rest, [b, c]);
  assert.equal(g.same, false);
});

test('leaves different notes with one title, empty ones and other workspaces alone', () => {
  mk('# Ideas\n\nbuild a boat'); mk('# Ideas\n\npaint the kitchen');
  mk('# Meeting\n\n## Who\n\n## Notes'); mk('# Meeting\n\n## Who\n\n## Notes\nbudget');
  mk('# '); mk('# ');
  mk('# Plan\n\nsame', { folder: 'A' }); mk('# Plan\n\nsame', { folder: 'B' });
  assert.equal(found(n => n.folder).length, 0);
  assert.equal(found().length, 1);
});

test('merging keeps every line, takes a folder and pin, and trashes the copies', async () => {
  const a = mk('# Plan\n\none thing\ntwo thing'), b = mk('# Plan\n\none thing\ntwo thing\nthree', { folder: 'Work', pinned: true });
  const got = await combine(found()[0]);
  assert.deepEqual([a.body, a.folder, a.pinned, b.deleted, got.conflicts], ['# Plan\n\none thing\ntwo thing\nthree', 'Work', true, true, 0]);
  assert.equal(b.body, '# Plan\n\none thing\ntwo thing\nthree');
});

test('an earlier version does not undo newer edits, whichever note it is', async () => {
  const a = mk('# Plan\n\nmeet at nine\nbring the map');
  await history.capture(store.plain(a), true);
  store.update(a.id, { body: '# Plan\n\nmeet at ten\nbring the map' });
  mk('# Plan\n\nmeet at nine\nbring the map');
  await combine(found()[0]);
  assert.equal(a.body, '# Plan\n\nmeet at ten\nbring the map');
  const old = mk('# Trip\n\nleave at six\npack light for two days'), b = mk('# Trip\n\nleave at six\npack light for two days');
  await history.capture(store.plain(b), true);
  store.update(b.id, { body: '# Trip\n\nleave at five\npack light for two days' });
  await combine(found()[0]);
  assert.equal(old.body, '# Trip\n\nleave at five\npack light for two days');
});

test('a conflict keeps both versions and stops there', async () => {
  const a = mk('# Plan\n\nthe long line both share\nmeet at nine'), b = mk('# Plan\n\nthe long line both share\nmeet at ten'), c = mk('# Plan\n\nthe long line both share\nmeet at noon');
  const { gone, conflicts } = await combine(found()[0]);
  assert.ok(conflicts && hasConflict(a.body) && a.body.includes('nine') && a.body.includes('ten'));
  assert.deepEqual([gone, b.deleted, c.deleted], [[b], true, false]);
  assert.equal(found().length, 0);
});

test('a doubled title is only dropped when both say the same', () => {
  assert.equal(undoubled('# Plan (1)\n\n# Plan\n\nx'), '# Plan\n\nx');
  assert.equal(undoubled('# 2026-01-05\n\n# Standup\nx'), '# 2026-01-05\n\n# Standup\nx');
});
