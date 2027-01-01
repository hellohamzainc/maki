import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url);
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
globalThis.addEventListener = () => {};
const store = await import('../js/store.js');
const history = await import('../js/history.js');
const { sameName, titled, alike, fold, adopt } = await import('../js/match.js');

test('file names that stand for a title', () => {
  for (const [name, title] of [['Plan', 'Plan'], ['Plan 2', 'Plan'], ['Plan (1)', 'Plan'], ['Plan - Copy', 'Plan'], ['Plan copy 2', 'Plan'], ['a-b- c-', 'a/b: c?'],
    ['Q1-plan', 'Q1: plan'], ['Plan 2', 'Plan 2'], ['Été', 'été'], ['旅行', '旅行'], ['x'.repeat(60), 'x'.repeat(90)]]) assert.equal(sameName(name, title), true, name + ' / ' + title);
  for (const [name, title] of [['Plan', 'Plan 2'], ['Chapter 1', 'Chapter 2'], ['2026-01-05', 'Standup'], ['Plan', 'Planning'], ['Plan', '']]) assert.equal(sameName(name, title), false, name + ' / ' + title);
});

test('a title is only added when the text has none', () => {
  assert.equal(titled('Shopping', '- milk').body, '# Shopping\n\n- milk');
  assert.equal(titled('My-note', 'My note\nbody').body, 'My note\nbody');
  assert.equal(titled('anything', '\n# Real title\nx').body, '\n# Real title\nx');
  assert.equal(titled('Plan', '---\ntags: [a]\n---\n\n# Plan\nx').head, false);
  assert.equal(titled('Guide', '## Intro\nx').body, '# Guide\n\n## Intro\nx');
});

test('copies are alike, notes from one template are not', () => {
  assert.equal(alike('# A\n\none two\nthree four', '# A\n\none two\nthree four\nfive'), true);
  assert.equal(alike('# Ideas\n\nbuild a boat', '# Ideas\n\npaint the kitchen'), false);
  assert.equal(alike('# Meeting\n\n## Who\nAnna\n\n## Notes\nbudget', '# Meeting\n\n## Who\nBen\n\n## Notes\nhiring'), false);
});

test('after a merge is undone, merging again asks again instead of dropping the copy', async () => {
  globalThis.setInterval = () => 0;
  history.init();
  const body = '# Plan\n\nthe long line both share\nmeet at nine', copy = body.replace('nine', 'ten');
  const n = store.create({ body });
  assert.equal(await fold(n, copy, 'copy'), 1);
  adopt(n, { body });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(await fold(n, copy, 'copy'), 1);
  assert.ok(n.body.includes('nine') && n.body.includes('ten'));
});
