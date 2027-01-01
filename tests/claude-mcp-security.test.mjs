import { register } from 'node:module';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
register('./fakes/hooks.mjs', { parentURL: import.meta.url, data: { real: ['crypto'] } });
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k,v) => mem.set(k,v), removeItem: k => mem.delete(k) };
globalThis.window = {};
globalThis.addEventListener = () => {};
const store = await import('../js/store.js');
const vault = await import('../js/crypto.js');
const disk = await import('./fakes/idb.mjs');
const { ClaudeFolder } = await import('../js/claude-folder.js');
const { hasConflict } = await import('../js/merge.js');

const files = new Map();
let data, share, a, b, privateNote, available, actions;
const io = async (act, id, {path, expected, text} = {}) => {
  if (act === 'forget' || act === 'close') return;
  if (!available) throw Error('unavailable');
  if (act === 'pick' || act === 'resume') return 'device:dir';
  if (act === 'scan') return [...files.keys()];
  if (act === 'read') return files.get(path);
  if (act !== 'change') throw Error('unknown');
  assert.equal(files.get(path) ?? null, expected);
  actions.push({path, text});
  if (text == null) files.delete(path); else files.set(path, text);
};
const db = { read: async () => structuredClone(data), write: async s => { data = structuredClone(s); } };
const start = () => new ClaudeFolder(io, db);
const file = n => share.state.rows.find(r => r.id === n.id).path;
beforeEach(async () => {
  store.clear(); disk.rows.clear(); mem.clear(); files.clear(); data = null; actions = []; available = true;
  privateNote = store.create({folder:'Personal',body:'# Alpha\nprivate sentinel'});
  store.create({folder:'Work/Child', body:'# Another private sentinel'});
  a = store.create({folder:'Work',body:'# Alpha\nfirst\nsecond\nthird'});
  b = store.create({folder:'Work',body:'# Beta'});
  const trash = store.create({folder:'Work',body:'trash sentinel'});
  store.remove(trash.id);
  share = start();
  await share.enable('Work');
  assert.equal(share.error, '');
});
const { answer } = await import('../js/claude-read.js');
const ask = (name, args = {}, audit = async () => {}) => answer(share, { name, args }, audit);

test('malformed and hostile requests are refused without touching disk', async () => {
  share.reading = true;
  const before = actions.length;
  const bad = [
    ['__proto__', {}], ['constructor', {}], ['hasOwnProperty', {}], [['list_notes'], {}],
    ['list_notes', null], ['list_notes', []], ['list_notes', 'x'],
    ['list_notes', JSON.parse('{"__proto__":1}')],
    ['list_notes', { offset: -1 }], ['list_notes', { offset: 2001 }], ['list_notes', { offset: 1.5 }], ['list_notes', { offset: '0' }],
    ['search_notes', {}], ['search_notes', { query: '   ' }], ['search_notes', { query: 'a'.repeat(161) }],
    ['search_notes', { query: 'é'.repeat(81) }], ['search_notes', { query: { $ne: 1 } }],
    ['read_note', {}], ['read_note', { id: 'a'.repeat(36) }], ['read_note', { id: a.id }],
    ['read_note', { id: '../'.repeat(12) }],
  ];
  for (const [name, args] of bad) await assert.rejects(ask(name, args), undefined, JSON.stringify([name, args]));
  assert.equal(actions.length, before);
});
test('regex and wildcard queries are literal', async () => {
  share.reading = true;
  for (const query of ['.*', '%', '(a+)+$', '[', '*']) assert.deepEqual((await ask('search_notes', { query })).notes, []);
});
test('trashed, extra-file and not-yet-allowed states return nothing', async () => {
  share.reading = true;
  const id = share.state.rows.find(r => r.id === a.id).token;
  files.set('planted.md', 'x');
  await assert.rejects(ask('read_note', { id }));
  files.delete('planted.md');
  store.remove(a.id);
  await assert.rejects(ask('read_note', { id }));
  share.mute();
  await assert.rejects(ask('list_notes'));
});
test('a failed audit blocks the read, and an account switch during it does too', async () => {
  share.reading = true;
  await assert.rejects(ask('list_notes', {}, async () => { throw Error('log full'); }));
  await assert.rejects(ask('list_notes', {}, async () => { localStorage.setItem('npplus.sync-owner', 'other'); }));
});
