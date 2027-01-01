import { test } from 'node:test';
import assert from 'node:assert/strict';
import { search, index, clear, parseQuery, lineWords, mark, nearly, facets, filtersIn, addFilter, dropFilter, complete } from '../js/search.js';

const day = 864e5, now = Date.now();
const at = (y, m, d) => +new Date(y, m - 1, d, 12);
const mk = (id, title, body, { tags = [], links = [], folder = '', pinned = false, created = now, updated = now } = {}) =>
  ({ id, title, body: `# ${title}\n\n${body}`, tags, links, folder, pinned, color: null, deleted: false, created, updated });

const list = [
  mk('plan', 'Launch plan', 'We ship the beta on Friday.\n- [ ] write notes\n- [x] fix bugs', { tags: ['work'], updated: now - 2 * day, created: at(2026, 3, 10) }),
  mk('diary', 'Garden diary', 'Tomatoes are red. The quick brown fox.', { tags: ['home', 'home/garden'], updated: now - 40 * day, created: at(2025, 6, 1) }),
  mk('links', 'Reading list', 'See [[Launch plan]] and https://example.com', { links: ['Launch plan'], folder: 'Work/Docs', pinned: true, created: at(2026, 3, 1) }),
  mk('pics', 'Trip photos', '![beach](att:0123456789abcdef01234567.png)\n[notes.pdf](att:0123456789abcdef01234567.bin)\n`code` here', { folder: 'Travel', updated: now - 400 * day, created: at(2024, 12, 31) }),
  mk('remind', 'Errands', '- [ ] call mom @remind 2026-12-01 09:00\nbuy milk, eggs!!!', { tags: ['home'], updated: now - 1 * day, created: at(2026, 2, 28) }),
];
const notes = new Map(list.map(n => [n.id, n]));
clear();
for (const n of list) index(n);
const q = s => search(s, notes).map(n => n.id).sort();

test('a leading minus leaves out notes with the word', () => {
  assert.deepEqual(q('-tomatoes'), ['links', 'pics', 'plan', 'remind']);
  assert.deepEqual(q('home -milk'), ['diary']);
  assert.deepEqual(q('-launch -garden'), ['pics', 'remind']);
});

test('a minus before a tag or folder leaves those out, children included', () => {
  assert.deepEqual(q('-#home'), ['links', 'pics', 'plan']);
  assert.deepEqual(q('-tag:home/garden'), ['links', 'pics', 'plan', 'remind']);
  assert.deepEqual(q('-in:work'), ['diary', 'pics', 'plan', 'remind']);
  assert.deepEqual(q('-is:pinned'), ['diary', 'pics', 'plan', 'remind']);
});

test('quotes match the exact phrase, punctuation included', () => {
  assert.deepEqual(q('"quick brown fox"'), ['diary']);
  assert.deepEqual(q('"brown quick"'), []);
  assert.deepEqual(q('"eggs!!!"'), ['remind']);
  assert.deepEqual(q('-"the beta"'), ['diary', 'links', 'pics', 'remind']);
  assert.deepEqual(q('"Tomatoes   ARE red"'), ['diary']);
});

test('title: only looks at the title', () => {
  assert.deepEqual(q('title:plan'), ['plan']);
  assert.deepEqual(q('-title:plan launch'), ['links']);
});

test('has: finds notes holding a kind of content', () => {
  assert.deepEqual(q('has:task'), ['plan', 'remind']);
  assert.deepEqual(q('has:tasks'), ['plan', 'remind']);
  assert.deepEqual(q('has:link'), ['links']);
  assert.deepEqual(q('has:image'), ['pics']);
  assert.deepEqual(q('has:file'), ['pics']);
  assert.deepEqual(q('has:url'), ['links']);
  assert.deepEqual(q('has:code'), ['pics']);
  assert.deepEqual(q('has:reminder'), ['remind']);
  assert.deepEqual(q('has:tag -has:task'), ['diary']);
  assert.deepEqual(q('has:nonsense').length, 5);
});

test('edited: and created: filter by date', () => {
  assert.deepEqual(q('edited:today'), ['links']);
  assert.deepEqual(q('edited:7d'), ['links', 'plan', 'remind']);
  assert.deepEqual(q('edited:<7d'), ['diary', 'pics']);
  assert.deepEqual(q('updated:>1y'), ['diary', 'links', 'plan', 'remind']);
  assert.deepEqual(q('created:2026'), ['links', 'plan', 'remind']);
  assert.deepEqual(q('created:2026-03'), ['links', 'plan']);
  assert.deepEqual(q('created:2026-03-01'), ['links']);
  assert.deepEqual(q('created:>=2026-03-01'), ['links', 'plan']);
  assert.deepEqual(q('created:>2026-03-01'), ['plan']);
  assert.deepEqual(q('created:<2026-03-01'), ['diary', 'pics', 'remind']);
  assert.deepEqual(q('created:<=2026-03-01'), ['diary', 'links', 'pics', 'remind']);
});

test('impossible or half-typed dates and empty operators filter nothing', () => {
  for (const s of ['created:2026-02-30', 'created:2026-13', 'edited:20', 'edited:', 'has:', 'title:', 'created:>']) assert.equal(q(s).length, 5, s);
});

test('the older operators still work', () => {
  assert.deepEqual(q('#home'), ['diary', 'remind']);
  assert.deepEqual(q('tag:work'), ['plan']);
  assert.deepEqual(q('in:travel'), ['pics']);
  assert.deepEqual(q('is:pinned'), ['links']);
  assert.deepEqual(q('in:"work/docs" reading'), ['links']);
});

test('negated words and phrases are not highlighted, phrases are', () => {
  assert.deepEqual(lineWords('fox -garden "brown fox" #home in:x'), ['brown fox', 'fox']);
  const s = mark(notes.get('diary').body, lineWords('"quick brown" -tomatoes'));
  assert.match(s, /<mark>quick brown<\/mark>/);
  assert.doesNotMatch(s, /<mark>Tomatoes<\/mark>/);
  assert.deepEqual(parseQuery('-- - "').not, []);
});

test('in: means the folder and what is under it, not its neighbours', () => {
  clear();
  const l = [mk('a', 'One', '', { folder: 'Work' }), mk('b', 'Two', '', { folder: 'Work/Plans' }), mk('c', 'Three', '', { folder: 'Workshop' }), mk('d', 'Four', '')];
  const m = new Map(l.map(n => [n.id, n])), f = s => search(s, m).map(n => n.id).sort();
  l.forEach(index);
  assert.deepEqual(f('in:work'), ['a', 'b']);
  assert.deepEqual(f('in:works'), ['c']);
  assert.deepEqual(f('in:wor'), ['a', 'b', 'c']);
  assert.deepEqual(f('in:plans'), ['b']);
  assert.deepEqual(f('-in:work'), ['c', 'd']);
  assert.deepEqual(f('is:unfiled'), ['d']);
});

test('narrowing: every chip leaves exactly the notes it says', () => {
  clear();
  const l = Array.from({ length: 30 }, (_, i) => mk('n' + i, 'Note ' + i, `garlic ${i % 4 ? '' : '\n- [ ] do it'}`, { folder: ['', 'Work', 'Work/Big Plans', 'Home'][i % 4], tags: i % 3 ? ['x'] : ['Y', 'x/z'], updated: now - i * 5 * day }));
  const m = new Map(l.map(n => [n.id, n]));
  l.forEach(index);
  for (const start of ['garlic', 'garlic in:work', 'garlic #x']) {
    const chips = facets(search(start, m), start);
    assert.ok(chips.length >= 3, `${start}: ${chips.length} chips`);
    for (const c of chips) assert.equal(search(addFilter(start, c.token), m).length, c.n, `${start} + ${c.token}`);
  }
  assert.ok(facets(search('garlic in:work', m), 'garlic in:work').some(c => c.token === 'in:"Work/Big Plans"' && c.label === 'Big Plans'));
  assert.deepEqual(facets([l[0]], 'garlic'), []);
});

test('filters show as labels, and are added and taken out whole', () => {
  assert.deepEqual(filtersIn('soup in:"Big Plans" -#old has:task "a phrase" is:unfiled').map(f => f.label), ['Big Plans', 'Not #old', 'With to-dos', 'No folder']);
  assert.equal(dropFilter('soup in:"Big Plans" #x', 'in:"Big Plans"'), 'soup #x');
  assert.equal(addFilter('soup in:work', 'is:unfiled'), 'soup is:unfiled');
  assert.equal(addFilter('soup #x', '#x'), 'soup #x');
});

test('a filter being typed offers ways to finish it, and stops once it is whole', () => {
  const o = { folders: [['Work', 3], ['Work/Big Plans', 1], ['Home', 2]], tags: [['client', 4], ['cook', 1]] };
  assert.deepEqual(complete('soup in:w', o).map(c => c.query), ['soup in:Work ', 'soup in:"Work/Big Plans" ']);
  assert.deepEqual(complete('in:pla', o).map(c => c.query), ['in:"Work/Big Plans" ']);
  assert.deepEqual(complete('-#c', o).map(c => c.query), ['-#client ', '-#cook ']);
  assert.ok(complete('has:', o).some(c => c.query === 'has:task '));
  for (const s of ['soup', 'in:work', '#client', 'in:work ', 'a#b', '']) assert.deepEqual(complete(s, o), [], s);
});

test('with no note holding every word, the closest come back with what they lack', () => {
  clear();
  const l = [mk('a', 'Garlic soup', 'with lemon'), mk('b', 'Lemon cake', 'sugar'), mk('c', 'Tyres', 'pressure'), ...Array.from({ length: 12 }, (_, i) => mk('z' + i, 'Filler ' + i, 'plain'))];
  const m = new Map(l.map(n => [n.id, n]));
  l.forEach(index);
  assert.deepEqual(nearly('garlic lemon zebra', m).map(x => [x.note.id, x.miss]), [['a', ['zebra']], ['b', ['garlic', 'zebra']]]);
  assert.deepEqual(nearly('zebra', m), []);
  assert.deepEqual(nearly('zebra giraffe', m), []);
});
