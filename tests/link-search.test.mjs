import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNotes, index, clear } from '../js/search.js';

const day = 864e5;
const mk = (id, title, { body = '', days = 1, folder = '', color = null, deleted = false } = {}) =>
  ({ id, title, body: `# ${title}\n\n${body}`, tags: [], folder, color, deleted, updated: Date.now() - days * day });

function setup(list) {
  clear();
  const notes = new Map(list.map(n => [n.id, n]));
  for (const n of notes.values()) if (!n.deleted) index(n);
  return (q, opts) => findNotes(q, notes, opts).map(r => r.note.id);
}

const find = setup([
  mk('welcome', 'Welcome to Notepad', { days: 3 }),
  mk('short', 'Welcome', { days: 30 }),
  mk('kitchen', 'Kitchen renovation quotes', { body: 'The plumber said the pipes are fine.', days: 700 }),
  mk('weekly', 'Weekly review', { days: 2 }),
  mk('meeting', 'Meeting notes 2024', { body: 'budget talk', days: .1 }),
  mk('long', 'Field notes 23: parallax quiver ember cascade', { days: .2 }),
  mk('daily', 'Daily', { folder: 'Templates' }),
  mk('gone', 'Welcome back', { deleted: true }),
  mk('old', 'Welcome archive', { color: 'null-archived', days: .3 }),
]);

test('the exact title comes first, then titles starting with it', () => {
  assert.deepEqual(find('welcome').slice(0, 2), ['short', 'welcome']);
  assert.equal(find('Welcome to Notepad')[0], 'welcome');
});

test('words in any order', () => assert.equal(find('notepad welcome')[0], 'welcome'));
test('a word cut short', () => assert.equal(find('kitch renov')[0], 'kitchen'));
test('a typo or two', () => {
  assert.equal(find('renovaton')[0], 'kitchen');
  assert.equal(find('welcom to notpad')[0], 'welcome');
});
test('letters in order, close together', () => assert.equal(find('wlcm')[0], 'welcome'));
test('scattered letters across a long title are not a match', () => assert.ok(!find('plumber').includes('long')));
test('then notes whose text has it', () => {
  assert.deepEqual(find('plumber'), ['kitchen']);
  assert.deepEqual(find('budget'), ['meeting']);
});
test('templates, deleted notes and the note itself are left out', () => {
  assert.deepEqual(find('daily'), []);
  assert.ok(!find('welcome back').includes('gone'));
  assert.ok(!find('welcome', { not: 'welcome' }).includes('welcome'));
});
test('archived notes rank below live ones', () => {
  const r = find('welcome');
  assert.ok(r.indexOf('old') > r.indexOf('welcome'));
});
test('an empty query lists the latest notes', () => {
  assert.deepEqual(find('', { limit: 3 }), ['meeting', 'long', 'old']);
});
test('nothing matching gives nothing', () => assert.deepEqual(find('zzqqxx'), []));

test('search splits terms like the text was split', async () => {
  const { search } = await import('../js/search.js');
  clear();
  const notes = new Map([['a', mk('a', 'Node.js tips', { body: 'use e.g. npm, see example.com' })], ['b', { ...mk('b', 'Other'), pinned: true }]]);
  for (const n of notes.values()) index(n);
  for (const q of ['node.js', 'e.g.', 'example.com', 'Node.JS tips']) assert.deepEqual(search(q, notes).map(n => n.id), ['a'], q);
  assert.deepEqual(search('Is:pinned', notes).map(n => n.id), ['b']);
  assert.equal(search('tag:', notes).length, 2, 'a bare tag: filters nothing yet');
});

test('accents are ignored both ways, in titles, text and highlights', async () => {
  const { search, mark } = await import('../js/search.js');
  const notes = [mk('cv', 'Update résumé', { body: 'Pastéis de Belém on Friday' }), mk('cafe', 'Cafe list', { body: 'naive coffee' })];
  const f = setup(notes), all = new Map(notes.map(n => [n.id, n]));
  assert.deepEqual(f('resume'), ['cv']);
  assert.deepEqual(f('café'), ['cafe']);
  assert.deepEqual(search('pasteis belem', all).map(n => n.id), ['cv']);
  assert.deepEqual(search('naïve', all).map(n => n.id), ['cafe']);
  assert.match(mark(notes[0].body, ['pasteis']), /<mark>Pastéis<\/mark>/);
});

test('the to-do list page stays out of search and link search unless asked for', async () => {
  const { search } = await import('../js/search.js');
  const notes = [mk('page', 'To-dos', { body: '- [ ] buy milk', color: 'todo' }), mk('shop', 'Shopping', { body: 'milk and bread' })];
  const f = setup(notes), all = new Map(notes.map(n => [n.id, n]));
  assert.deepEqual(search('milk', all).map(n => n.id), ['shop']);
  assert.deepEqual(search('is:todo milk', all).map(n => n.id), ['page']);
  assert.deepEqual(f('to-dos'), []);
});
