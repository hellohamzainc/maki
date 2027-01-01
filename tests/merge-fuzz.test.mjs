import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge, hasConflict } from '../js/merge.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32);
}
const WORDS = ['alpha', 'beta', 'gamma', '', '# Head', '- item', '  indented', 'x y z', '```', '> q', 'same', 'same', '\t'];
function doc(r, lines = 1 + Math.floor(r() * 30)) {
  return Array.from({ length: lines }, () => WORDS[Math.floor(r() * WORDS.length)]).join('\n');
}
function edit(r, text, n = 1 + Math.floor(r() * 4)) {
  const lines = text.split('\n');
  for (let k = 0; k < n; k++) {
    const at = Math.floor(r() * (lines.length + 1)), x = r();
    if (x < 0.25 && lines.length > 1) lines.splice(Math.min(at, lines.length - 1), 1);
    else if (x < 0.5 && at < lines.length) lines[at] = WORDS[Math.floor(r() * WORDS.length)];
    else if (x < 0.75 && at < lines.length) lines[at] = lines[at] + ' extra' + k;
    else lines.splice(at, 0, 'new ' + Math.floor(r() * 1e6));
  }
  return lines.join('\n');
}

test('one side unchanged: the merge is exactly the other side', () => {
  const r = rng(1);
  for (let k = 0; k < 5000; k++) {
    const base = doc(r), x = edit(r, base);
    assert.equal(merge(base, base, x).text, x);
    assert.equal(merge(base, x, base).text, x);
    assert.equal(merge(base, base, x).conflicts, 0);
  }
});

test('both sides made the same edit: taken once, no conflict', () => {
  const r = rng(2);
  for (let k = 0; k < 5000; k++) {
    const base = doc(r), x = edit(r, base);
    assert.deepEqual(merge(base, x, x), { text: x, conflicts: 0 });
  }
});

test('lines added on either side always survive the merge', () => {
  const r = rng(3);
  for (let k = 0; k < 5000; k++) {
    const base = doc(r);
    const ins = (text, tag) => {
      const lines = text.split('\n');
      const added = [];
      for (let j = 0; j < 1 + Math.floor(r() * 3); j++) {
        const line = `${tag}-${k}-${j}`;
        lines.splice(Math.floor(r() * (lines.length + 1)), 0, line);
        added.push(line);
      }
      return [lines.join('\n'), added];
    };
    const [mine, a] = ins(edit(r, base, Math.floor(r() * 2)), 'MINE');
    const [theirs, b] = ins(edit(r, base, Math.floor(r() * 2)), 'THEIRS');
    const out = merge(base, mine, theirs);
    for (const line of [...a, ...b]) assert.ok(out.text.split('\n').includes(line), `lost ${line}\nbase:${JSON.stringify(base)}\nmine:${JSON.stringify(mine)}\ntheirs:${JSON.stringify(theirs)}\nout:${JSON.stringify(out.text)}`);
    assert.equal(out.conflicts > 0, hasConflict(out.text));
  }
});

test('an overlapping edit keeps both versions, never one silently', () => {
  const base = 'a\nb\nc', mine = 'a\nB-mine\nc', theirs = 'a\nB-theirs\nc';
  const out = merge(base, mine, theirs);
  assert.equal(out.conflicts, 1);
  assert.ok(out.text.includes('B-mine') && out.text.includes('B-theirs'));
});

test('random documents never throw and report a sane conflict count', () => {
  const r = rng(4);
  for (let k = 0; k < 3000; k++) {
    const base = doc(r), mine = edit(r, base), theirs = edit(r, base);
    const out = merge(base, mine, theirs);
    assert.equal(typeof out.text, 'string');
    assert.ok(Number.isInteger(out.conflicts) && out.conflicts >= 0);
  }
});

test('big notes merge in bounded time (the UI thread waits on this)', () => {
  const r = rng(5);
  const big = Array.from({ length: 20000 }, (_, i) => `line ${i} ${'w'.repeat(20)}`).join('\n');
  const mine = big.split('\n').map((l, i) => (i % 97 ? l : l + ' mine')).join('\n');
  const theirs = big.split('\n').map((l, i) => (i % 89 ? l : l + ' theirs')).join('\n');
  let t = performance.now();
  const out = merge(big, mine, theirs);
  assert.ok(performance.now() - t < 2500, `20k-line merge took ${(performance.now() - t).toFixed(0)} ms`);
  assert.ok(out.text.includes('line 97 ' + 'w'.repeat(20) + ' mine') && out.text.includes('line 89 ' + 'w'.repeat(20) + ' theirs'));
  const rand = () => Array.from({ length: 20000 }, () => r().toString(36)).join('\n');
  t = performance.now();
  const wild = merge(rand(), rand(), rand());
  assert.ok(performance.now() - t < 6000, `unrelated 20k-line merge took ${(performance.now() - t).toFixed(0)} ms`);
  assert.ok(wild.conflicts >= 1);
});
