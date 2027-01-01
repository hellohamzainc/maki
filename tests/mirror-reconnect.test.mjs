import { register } from 'node:module';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url);
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; } };
globalThis.addEventListener = () => {};
globalThis.document = { hidden: false };
globalThis.setInterval = () => 0;
Object.defineProperty(globalThis.navigator, 'locks', { value: undefined, configurable: true });

const disk = new Map();
let clock = 1000;
const put = (p, text) => disk.set(p, { text, m: ++clock, s: Buffer.byteLength(text) });
const cmds = {
  vault_pick: () => '/vault',
  vault_root: () => '/vault',
  vault_forget: () => {},
  vault_scan: () => [...disk].filter(([p]) => !p.startsWith('.')).map(([p, f]) => [p, f.m, f.s]),
  vault_read: ({ path }) => disk.get(path).text,
  vault_write: ({ path, text, expect }) => {
    if (!expect && disk.has(path)) throw 'exists';
    put(path, text);
    return [disk.get(path).m, disk.get(path).s];
  },
  vault_move: ({ from, to }) => {
    if (disk.has(to)) throw 'exists';
    disk.set(to, disk.get(from));
    disk.delete(from);
  },
  vault_remove: ({ path }) => void disk.delete(path),
};
globalThis.window = { __TAURI__: { core: { invoke: async (c, a) => cmds[c](a) } } };

const store = await import('../js/store.js');
const mirror = await import('../js/mirror.js');
const history = await import('../js/history.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 3; i++) { mirror.syncNow(); await wait(20); while (mirror.status().busy) await wait(5); } };
const bodies = () => store.live().map(n => n.body).sort();
const connect = async () => { await mirror.start(); assert.equal(await mirror.choose(), true); await settle(); };

beforeEach(async () => {
  await mirror.stop();
  [...store.notes.keys()].forEach(store.purge);
  disk.clear();
});

test('a file saved with Export note opens with its title once', async () => {
  put('Autumn-issue-editorial-plan.md', '# Autumn issue: editorial plan\n\ntext');
  await connect();
  assert.deepEqual(bodies(), ['# Autumn issue: editorial plan\n\ntext']);
});

test('numbered and copied files keep their one title', async () => {
  put('Thoughts.md', '# Thoughts\n\none');
  put('Thoughts 2.md', '# Thoughts\n\ntwo');
  put('Plan (1).md', '# Plan\n\nthree');
  put('Trip - Copy.md', '# Trip\n\nfour');
  await connect();
  assert.deepEqual(bodies(), ['# Plan\n\nthree', '# Thoughts\n\none', '# Thoughts\n\ntwo', '# Trip\n\nfour']);
});

test('properties at the top of a file do not hide its title', async () => {
  put('Plan.md', '---\ntags: work\n---\n# Plan\n\nx');
  await connect();
  assert.deepEqual(bodies(), ['---\ntags: work\n---\n# Plan\n\nx']);
});

test('a file named differently from its heading keeps the name, which links use', async () => {
  put('2026-01-05.md', '# Standup\n\nx');
  await connect();
  assert.deepEqual(bodies(), ['# 2026-01-05\n\n# Standup\n\nx']);
  assert.equal(disk.get('2026-01-05.md').text, '# Standup\n\nx');
});

test('reconnecting the same folder adds nothing', async () => {
  store.create({ body: '# Thoughts\n\none' });
  store.create({ body: '# Thoughts\n\ntwo' });
  store.create({ body: '# Q1: plan?\n\nx', folder: 'Work' });
  store.create({ body: 'No heading here\nx' });
  await connect();
  const before = bodies(), files = [...disk.keys()].sort();
  await mirror.stop();
  await connect();
  assert.deepEqual(bodies(), before);
  assert.deepEqual([...disk.keys()].sort(), files);
});

test('copies from another place join the note instead of doubling it', async () => {
  store.create({ body: '# Plan\n\nfirst thing to do\nsecond thing to do\nadded in the browser', folder: 'Work' });
  put('natino-notes/Plan.md', '# Plan\n\nfirst thing to do\nsecond thing to do');
  await connect();
  assert.deepEqual(bodies(), ['# Plan\n\nfirst thing to do\nsecond thing to do\nadded in the browser']);
});

test('different notes that share a title stay apart', async () => {
  store.create({ body: '# Ideas\n\nbuild a boat', folder: 'Work' });
  put('Home/Ideas.md', '# Ideas\n\npaint the kitchen');
  await connect();
  assert.equal(store.live().length, 2);
});

test('a doubled title from an older build is put right on reconnecting', async () => {
  store.create({ body: '# Thoughts 2\n\n# Thoughts\n\ntwo' });
  put('Thoughts 2.md', '# Thoughts\n\ntwo');
  await connect();
  assert.deepEqual(bodies(), ['# Thoughts\n\ntwo']);
});

test('when sync swaps a note for the account copy, the file stays put', async () => {
  const a = store.create({ body: '# Plan\n\nx' });
  await connect();
  const b = store.create({ body: '# Plan\n\nx' });
  await settle();
  assert.deepEqual([...disk.keys()].sort(), ['Plan 2.md', 'Plan.md']);
  store.emit('replaced', { from: a.id, to: b.id });
  store.purge(a.id);
  await settle();
  assert.deepEqual([...disk.keys()], ['Plan.md']);
  assert.equal(store.live().length, 1);
});

test('a stale copy in the folder does not undo newer edits', async () => {
  const n = store.create({ body: '# Plan\n\nmeet at nine\nbring the map' });
  await history.capture(store.plain(n), true);
  store.update(n.id, { body: '# Plan\n\nmeet at ten\nbring the map' });
  put('Plan.md', '# Plan\n\nmeet at nine\nbring the map');
  await connect();
  assert.deepEqual(bodies(), ['# Plan\n\nmeet at ten\nbring the map']);
  assert.equal(disk.get('Plan.md').text, '# Plan\n\nmeet at ten\nbring the map\n');
});

test('edits on both sides of a known version merge without a conflict', async () => {
  const n = store.create({ body: '# Plan\n\nmeet at nine\n\nbring the map' });
  await connect();
  await history.capture(store.plain(n), true);
  store.update(n.id, { body: '# Plan\n\nmeet at ten\n\nbring the map' });
  put('Plan.md', '# Plan\n\nmeet at nine\n\nbring the map and a pen\n');
  await settle();
  assert.deepEqual(bodies(), ['# Plan\n\nmeet at ten\n\nbring the map and a pen']);
});

test('files keep a name that already fits, until the note is renamed', async () => {
  put('Autumn-issue-editorial-plan.md', '# Autumn issue: editorial plan\n\ntext');
  await connect();
  const n = store.live()[0];
  store.update(n.id, { body: '# Autumn issue: editorial plan\n\nmore' });
  await settle();
  assert.deepEqual([...disk.keys()], ['Autumn-issue-editorial-plan.md']);
  store.update(n.id, { body: '# Winter issue\n\nmore' });
  await settle();
  assert.deepEqual([...disk.keys()], ['Winter issue.md']);
});
