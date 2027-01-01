import { register } from 'node:module';
import { test, before } from 'node:test';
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
  vault_scan: () => [...disk].filter(([p]) => !p.split('/').some(x => x.startsWith('.'))).map(([p, f]) => [p, f.m, f.s]),
  vault_read: ({ path }) => { if (!disk.has(path)) throw 'not found'; return disk.get(path).text; },
  vault_write: ({ path, text, expect }) => {
    const cur = disk.get(path);
    if (!expect && cur) throw 'exists';
    if (expect && (!cur || cur.m !== expect[0] || cur.s !== expect[1])) throw 'changed';
    put(path, text);
    return [disk.get(path).m, disk.get(path).s];
  },
  vault_move: ({ from, to }) => {
    if (!disk.has(from)) throw 'not found';
    if (disk.has(to) && from.toLowerCase() !== to.toLowerCase()) throw 'exists';
    const f = disk.get(from);
    disk.delete(from);
    disk.set(to, f);
  },
  vault_remove: ({ path }) => void disk.delete(path),
};
globalThis.window = { __TAURI__: { core: { invoke: async (c, a) => cmds[c](a) } } };

const store = await import('../js/store.js');
const mirror = await import('../js/mirror.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 3; i++) { mirror.syncNow(); await wait(20); while (mirror.status().busy) await wait(5); } };
const byTitle = t => store.live().find(n => n.title === t);
const text = p => disk.get(p)?.text;
let ideas;

before(async () => {
  put('Shopping.md', '- milk\n');
  put('Work/Plan.md', '# Plan\r\n\r\nstep one\r\n');
  ideas = store.create({ body: '# Ideas\n\nfoo' });
  store.create({ body: '# ' });
  await mirror.start();
  assert.equal(await mirror.choose(), true);
  await settle();
});

test('connecting writes the notes and reads the files already there', () => {
  assert.equal(text('Ideas.md'), '# Ideas\n\nfoo\n');
  assert.equal(byTitle('Shopping').body, '# Shopping\n\n- milk');
  assert.equal(byTitle('Plan').body, '# Plan\n\nstep one');
  assert.equal(byTitle('Plan').folder, 'Work');
  assert.ok(![...disk.keys()].some(p => p.startsWith('Untitled')));
  assert.equal(mirror.status().err, '');
});

test('an edit here goes to the file, without the title Natino added, keeping CRLF', async () => {
  store.update(byTitle('Shopping').id, { body: '# Shopping\n\n- milk\n- eggs' });
  store.update(byTitle('Plan').id, { body: '# Plan\n\nstep one\nstep two' });
  await settle();
  assert.equal(text('Shopping.md'), '- milk\n- eggs\n');
  assert.equal(text('Work/Plan.md'), '# Plan\r\n\r\nstep one\r\nstep two\r\n');
});

test('an edit made in the folder comes back into the note', async () => {
  put('Shopping.md', '- milk\n- eggs\n- bread\n');
  await settle();
  assert.equal(byTitle('Shopping').body, '# Shopping\n\n- milk\n- eggs\n- bread');
  assert.equal(text('Shopping.md'), '- milk\n- eggs\n- bread\n');
});

test('a new file in the folder becomes a note in that folder', async () => {
  put('Journal/2026/Monday.md', '# Monday\n\nhello');
  await settle();
  const n = byTitle('Monday');
  assert.equal(n.folder, 'Journal/2026');
  assert.equal(n.body, '# Monday\n\nhello');
});

test('renaming or moving a file renames the note instead of making a new one', async () => {
  const id = byTitle('Plan').id, count = store.live().length;
  const f = disk.get('Work/Plan.md');
  disk.delete('Work/Plan.md');
  disk.set('Archive/Roadmap.md', f);
  await settle();
  const n = store.notes.get(id);
  assert.equal(store.live().length, count);
  assert.equal(n.title, 'Roadmap');
  assert.equal(n.folder, 'Archive');
  assert.match(text('Archive/Roadmap.md'), /^# Roadmap\r\n/);
  assert.equal(disk.has('Work/Plan.md'), false);
});

test('renaming a note or changing its folder moves its file', async () => {
  store.update(ideas.id, { body: '# Thoughts\n\nfoo', folder: 'Inbox' });
  await settle();
  assert.equal(disk.has('Ideas.md'), false);
  assert.equal(text('Inbox/Thoughts.md'), '# Thoughts\n\nfoo\n');
});

test('two notes with one title get separate files', async () => {
  store.create({ body: '# Thoughts\n\nother', folder: 'Inbox' });
  await settle();
  assert.equal(text('Inbox/Thoughts 2.md'), '# Thoughts\n\nother\n');
  assert.equal(text('Inbox/Thoughts.md'), '# Thoughts\n\nfoo\n');
});

test('changed in both places: nothing is lost, the note shows a conflict', async () => {
  const id = byTitle('Monday').id, f = disk.get('Journal/2026/Monday.md');
  store.update(id, { body: '# Monday\n\nhello from Natino' });
  put('Journal/2026/Monday.md', '# Monday\n\nhello from Obsidian');
  assert.notEqual(f.m, disk.get('Journal/2026/Monday.md').m);
  await settle();
  await settle();
  const body = store.notes.get(id).body;
  assert.match(body, /hello from Natino/);
  assert.match(body, /hello from Obsidian/);
  assert.match(body, /==⇅ /);
  assert.equal(text('Journal/2026/Monday.md'), body + '\n');
});

test('trash goes to .trash, restoring brings it back, purging deletes the file', async () => {
  store.remove(ideas.id);
  await settle();
  assert.equal(disk.has('Inbox/Thoughts.md'), false);
  assert.equal(text('.trash/Inbox/Thoughts.md'), '# Thoughts\n\nfoo\n');
  store.restore(ideas.id);
  await settle();
  assert.equal(text('Inbox/Thoughts.md'), '# Thoughts\n\nfoo\n');
  store.remove(ideas.id);
  await settle();
  store.purge(ideas.id);
  await settle();
  assert.equal([...disk.keys()].some(p => p.includes('Thoughts.md')), false);
});

test('a file deleted in the folder moves its note to the trash', async () => {
  const id = byTitle('Shopping').id;
  disk.delete('Shopping.md');
  await settle();
  assert.equal(store.notes.get(id).deleted, true);
});

test('most files vanishing at once pauses instead of trashing everything', async () => {
  for (let i = 0; i < 12; i++) store.create({ body: `# Bulk ${i}\n\nx` });
  await settle();
  const live = store.live().length;
  for (let i = 0; i < 12; i++) disk.delete(`Bulk ${i}.md`);
  [...disk.keys()].filter(p => !p.startsWith('.')).forEach(p => disk.delete(p));
  await settle();
  assert.equal(store.live().length, live);
  assert.match(mirror.status().err, /missing/);
});

test('file names are safe on every system', () => {
  assert.equal(mirror.safe('a/b: c?'), 'a-b- c-');
  assert.equal(mirror.safe('CON'), 'CON_');
  assert.equal(mirror.safe('...'), 'Untitled');
  assert.equal(mirror.safe('[[x]] #y'), '--x-- -y');
});
