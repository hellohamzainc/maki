import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
register('./fakes/hooks.mjs', import.meta.url);
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = {};
globalThis.addEventListener = () => {};
const { render } = await import('../js/md.js');
const store = await import('../js/store.js');
const { safe } = await import('../js/mirror.js');

test('replacement patterns in nested lists stay text', () => {
  for (const t of ['$&', '$`', "$'", '$1', '$$'])
    assert.equal(render(`- a\n  - x ${t} y\n- b`), `<ul><li><span>a</span><ul><li><span>x ${t.replace('&', '&amp;')} y</span></li></ul></li><li><span>b</span></li></ul>`);
  assert.ok(render('- a\n  - $` x\n'.repeat(18)).length < 2000, 'output no longer doubles with every line');
});

test('unclosed quotes in a code block stay fast', () => {
  const at = performance.now();
  render('```js\n' + '"\\'.repeat(50000) + '\n```');
  assert.ok(performance.now() - at < 1500);
  assert.match(render('```js\nconst a = "b"\n```'), /<span class="s">&quot;b&quot;<\/span>/);
});

test('no replacement text is built from note text or file names', () => {
  // A string as second argument gives $& and $` a meaning. Notes and names must go through a function.
  assert.match(readFileSync(new URL('../js/mirror.js', import.meta.url), 'utf8'), /\(\) => `# \$\{name\}`/);
  assert.match(readFileSync(new URL('../js/paste.js', import.meta.url), 'utf8'), /replace\(t, \(\) => m \+ t \+ m\)/);
});

test('impossible dates become real ones', () => {
  for (const v of [1e300, -1e300, NaN, Infinity, 'x', null]) {
    const n = store.clean({ id: 'a', body: 'x', created: v, updated: v });
    for (const k of ['created', 'updated']) assert.ok(!Number.isNaN(new Date(n[k]).getTime()), `${k} ${v}`);
    assert.ok(Math.abs(n.created - Date.now()) < 5000, `created ${v} falls back to now`);
  }
});

test('cutting never splits an emoji, and folder names settle', () => {
  const whole = s => assert.ok(s.isWellFormed(), s.slice(-3));
  whole(store.titleOf('a'.repeat(119) + '😀'));
  whole(store.folderOf('a'.repeat(199) + '😀'));
  whole(safe('a'.repeat(99) + '😀'));
  const f = store.folderOf('a'.repeat(199) + '/b');
  assert.equal(store.folderOf(f), f);
});
