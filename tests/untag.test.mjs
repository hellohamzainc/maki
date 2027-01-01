import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url);
const mem = new Map();
globalThis.localStorage = {
  getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)),
  removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; },
};
const store = await import('../js/store.js');
const drop = (body, tag) => { const n = store.create({ body }); store.untag(n.id, tag); return store.notes.get(n.id); };

for (const [name, body, tag, want] of [
  ['the closing tag line goes, blank line and all', '# A\n\ntext\n\n#work', 'work', '# A\n\ntext'],
  ['other tags on the line stay', '# A\n\ntext\n\n#work #home #gym', 'home', '# A\n\ntext\n\n#work #gym'],
  ['first and last of the line', '# A\n\n#work #home', 'work', '# A\n\n#home'],
  ['a tag line in the middle', '# A\n\n#work\n\ntext', 'work', '# A\n\ntext'],
  ['in a sentence only the # goes', '# A\n\nlike #work, daily', 'work', '# A\n\nlike work, daily'],
  ['a stray slash goes too', '# A\n\nlike /#work today', 'work', '# A\n\nlike work today'],
  ['every copy at once', '# A\n\nlike #work\n\n#home #work', 'work', '# A\n\nlike work\n\n#home'],
  ['longer and nested tags are other tags', '# A\n\n#work #work/a #works', 'work', '# A\n\n#work/a #works'],
  ['code and links are left alone', '# A\n\n`#work` [[X #work]] [a #work](b)\n\n```\n#work\n```\n\n#work', 'work', '# A\n\n`#work` [[X #work]] [a #work](b)\n\n```\n#work\n```'],
  ['a note with nothing else', '# A\n\n#work', 'work', '# A'],
]) test(name, () => {
  const n = drop(body, tag);
  assert.equal(n.body, want);
  if (!body.includes('[[')) assert.ok(!n.tags.includes(tag));
});

test('locked notes and tags the note lacks change nothing', () => {
  const n = store.create({ body: '# A\n\n#work' });
  assert.equal(store.untag(n.id, 'home'), null);
  store.setMeta(n.id, { locked: true });
  assert.equal(store.untag(n.id, 'work'), null);
  assert.equal(store.notes.get(n.id).body, '# A\n\n#work');
});
