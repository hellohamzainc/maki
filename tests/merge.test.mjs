import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge, common, marker, hasConflict, START, MID, END } from '../js/merge.js';

const base = '# Groceries\n\n- milk\n- eggs\n- bread\n\nCall mum on Sunday.';

test('identical edits', () => {
  const x = base + '\n\nmore';
  assert.deepEqual(merge(base, x, x), { text: x, conflicts: 0 });
});

test('only one side changed', () => {
  const mine = base.replace('eggs', 'eggs (12)');
  assert.deepEqual(merge(base, mine, base), { text: mine, conflicts: 0 });
  assert.deepEqual(merge(base, base, mine), { text: mine, conflicts: 0 });
});

test('different lines merge', () => {
  const mine = base.replace('- milk', '- oat milk');
  const theirs = base.replace('Call mum on Sunday.', 'Call mum on Saturday.');
  const r = merge(base, mine, theirs);
  assert.equal(r.conflicts, 0);
  assert.equal(r.text, base.replace('- milk', '- oat milk').replace('Sunday', 'Saturday'));
});

test('both append at the end: kept once each, no conflict text lost', () => {
  const r = merge(base, base + '\n- butter', base + '\n- jam');
  assert.ok(r.text.includes('- butter') && r.text.includes('- jam'));
});

test('insertions in different places', () => {
  const mine = base.replace('- eggs', '- eggs\n- cheese');
  const theirs = '# Groceries\n\nFor the weekend.\n\n- milk\n- eggs\n- bread\n\nCall mum on Sunday.';
  const r = merge(base, mine, theirs);
  assert.equal(r.conflicts, 0);
  assert.equal(r.text, '# Groceries\n\nFor the weekend.\n\n- milk\n- eggs\n- cheese\n- bread\n\nCall mum on Sunday.');
});

test('different words of the same paragraph merge', () => {
  const p = 'The quick brown fox jumps over the lazy dog today.';
  const r = merge(p, p.replace('quick', 'swift'), p.replace('lazy', 'sleepy'));
  assert.deepEqual(r, { text: 'The swift brown fox jumps over the sleepy dog today.', conflicts: 0 });
});

test('same words changed differently: both versions of the whole block, between markers', () => {
  const mine = base.replace('bread', 'rye bread');
  const theirs = base.replace('bread', 'bagels');
  const r = merge(base, mine, theirs, { mine: 'Mac · 14:02', theirs: 'another device · 13:58' });
  assert.equal(r.conflicts, 1);
  assert.equal(r.text, [
    '# Groceries', '',
    '==⇅ Conflict · Mac · 14:02==', '', '- milk', '- eggs', '- rye bread', '',
    '==⇅ Other version · another device · 13:58==', '', '- milk', '- eggs', '- bagels', '',
    END, '', 'Call mum on Sunday.'].join('\n'));
});

test('deleted on one side, edited on the other: the edit wins', () => {
  const r = merge(base, base.replace('\n\nCall mum on Sunday.', ''), base.replace('Sunday', 'Monday'));
  assert.equal(r.conflicts, 0);
  assert.ok(r.text.endsWith('Call mum on Monday.'));
});

test('empty base (both started from nothing): both kept', () => {
  assert.deepEqual(merge('', 'a', 'b'), { text: 'a\n\nb', conflicts: 0 });
});

test('large notes with scattered edits', () => {
  const lines = Array.from({ length: 3000 }, (_, i) => `line ${i}`);
  const mine = [...lines], theirs = [...lines];
  mine[100] = 'mine 100'; mine[2000] = 'mine 2000';
  theirs[500] = 'theirs 500'; theirs.splice(2500, 0, 'theirs new');
  const r = merge(lines.join('\n'), mine.join('\n'), theirs.join('\n'));
  assert.equal(r.conflicts, 0);
  const out = r.text.split('\n');
  assert.equal(out.length, 3001);
  assert.ok(out.includes('mine 100') && out.includes('mine 2000') && out.includes('theirs 500') && out.includes('theirs new'));
});

test('random edits: one-sided changes pass through, disjoint ones merge', () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const edit = arr => {
    const x = [...arr];
    for (let e = rnd(4) + 1; e--;) {
      const at = rnd(x.length + 1), op = rnd(3);
      if (op === 0) x.splice(at, 0, 'new ' + rnd(1e6));
      else if (op === 1 && x.length) x.splice(Math.min(at, x.length - 1), 1);
      else if (x.length) x[Math.min(at, x.length - 1)] = 'changed ' + rnd(1e6);
    }
    return x;
  };
  for (let t = 0; t < 2000; t++) {
    const o = Array.from({ length: rnd(30) }, () => 'l' + rnd(8));
    const a = edit(o).join('\n'), b = edit(o).join('\n'), base = o.join('\n');
    assert.equal(merge(base, a, base).text, a);
    assert.equal(merge(base, base, b).text, b);
    const half = o.length >> 1;
    const a2 = [...edit(o.slice(0, half)), ...o.slice(half)].join('\n');
    const b2 = [...o.slice(0, half), '---', ...edit(o.slice(half))];
    const r = merge(base, a2, b2.join('\n'));
    for (const line of b2) if (line.startsWith('new ') || line.startsWith('changed ')) assert.ok(r.text.includes(line));
  }
});


test('both added to the end of a list: one list, no conflict', () => {
  const r = merge(base, base.replace('- bread', '- bread\n- apples'), base.replace('- bread', '- bread\n- jam'));
  assert.deepEqual(r, { text: base.replace('- bread', '- bread\n- apples\n- jam'), conflicts: 0 });
});

test('both added a paragraph at the end: separate paragraphs, older edit first', () => {
  const j = '# Journal\n\nMonday: fine';
  const phone = j + '\n\nTuesday (phone)', laptop = j + '\n\nTuesday (laptop)';
  assert.equal(merge(j, phone, laptop).text, j + '\n\nTuesday (phone)\n\nTuesday (laptop)');
  assert.equal(merge(j, phone, laptop, { first: 'theirs' }).text, j + '\n\nTuesday (laptop)\n\nTuesday (phone)');
});

test('both added the same line and different ones: the shared line once', () => {
  const r = merge('a', 'a\n- x\n- y', 'a\n- x\n- z');
  assert.deepEqual(r, { text: 'a\n- x\n- y\n- z', conflicts: 0 });
});

test('both added the same lines in a different order: each once', () => {
  assert.equal(merge('a', 'a\n- x\n- y', 'a\n- y\n- x').text, 'a\n- x\n- y');
  assert.equal(merge('a\nz', 'a\n- milk\n- eggs\nz', 'a\n- eggs\n- bread\n- milk\nz').text, 'a\n- milk\n- eggs\n- bread\nz');
});

test('without union, additions at one place are a conflict', () => {
  assert.equal(merge('a', 'a\nx', 'a\ny', { union: false }).conflicts, 1);
});

test('a conflict in a table keeps each version a whole table', () => {
  const t = 'Intro\n\n| k | v |\n|---|---|\n| a | 1 |\n| b | 1 |\n\nEnd';
  const r = merge(t, t.replace('| a | 1 |', '| a | 2 |'), t.replace('| a | 1 |', '| a | 3 |'));
  assert.equal(r.conflicts, 1);
  const [, a, b] = r.text.split(/==⇅ [^\n]*==/);
  assert.match(a, /\| k \| v \|\n\|---\|---\|\n\| a \| 2 \|\n\| b \| 1 \|/);
  assert.match(b, /\| k \| v \|\n\|---\|---\|\n\| a \| 3 \|\n\| b \| 1 \|/);
  assert.ok(r.text.startsWith('Intro\n\n') && r.text.endsWith(END + '\n\nEnd'));
});

test('two conflicts in one block become one', () => {
  const l = '- one\n- two\n- three\n- four';
  const r = merge(l, l.replace('one', 'ONE').replace('four', 'FOUR'), l.replace('one', '1').replace('four', '4'));
  assert.equal(r.conflicts, 1);
});

test('a conflict never splits a code fence', () => {
  const c = 'x\n\n```\nlet a = 1\n\nlet b = 2\n```\n\ny';
  const r = merge(c, c.replace('b = 2', 'b = 3'), c.replace('b = 2', 'b = 4'));
  const [, a, b] = r.text.split(/==⇅ [^\n]*==/);
  for (const side of [a, b]) assert.equal((side.match(/```/g) || []).length, 2);
});

test('title changed on both: a conflict at the top, both titles kept', () => {
  const r = merge('# Plan\n\nbody', '# Plan v2\n\nbody', '# Final plan\n\nbody');
  assert.equal(r.conflicts, 1);
  assert.ok(r.text.startsWith(START('')) && r.text.includes('# Plan v2') && r.text.includes('# Final plan') && r.text.endsWith(END + '\n\nbody'));
});

test('moved on one side, edited on the other: the edit lands where it was moved', () => {
  const o = 'Alpha paragraph here\n\nBeta paragraph here\n\nGamma';
  const moved = 'Beta paragraph here\n\nAlpha paragraph here\n\nGamma';
  const edited = 'Alpha paragraph here, edited\n\nBeta paragraph here\n\nGamma';
  const want = 'Beta paragraph here\n\nAlpha paragraph here, edited\n\nGamma';
  assert.deepEqual(merge(o, moved, edited), { text: want, conflicts: 0 });
  assert.deepEqual(merge(o, edited, moved), { text: want, conflicts: 0 });
});

test('markers: parsed back, labels cannot break them', () => {
  assert.deepEqual(marker(START('Mac == app\nx')), { role: 'start', label: 'Mac app x' });
  assert.deepEqual(marker(MID('')), { role: 'mid', label: 'the other device' });
  assert.deepEqual(marker(END), { role: 'end', label: '' });
  assert.equal(marker('==⇅ something else=='), null);
  assert.ok(hasConflict('a\n' + END) && hasConflict('x\n==⇅ Edited on two devices — keep the version you want, then delete this line==') && !hasConflict('a == b'));
});

test('no common version: the shared lines are the base, differences are conflicts', () => {
  const a = '# T\n\none\ntwo mine\nthree', b = '# T\n\none\ntwo theirs\nthree\nfour';
  assert.equal(common(a, b), '# T\n\none\nthree');
  const r = merge(common(a, b), a, b, { union: false });
  assert.equal(r.conflicts, 1);
  assert.ok(['two mine', 'two theirs', 'four'].every(l => r.text.includes(l)));
});
