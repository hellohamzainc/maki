import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SHAPES, ICON } from '../js/icons.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('icons stamped into the HTML match js/icons.js', () => {
  for (const f of ['index.html', 'quick.html']) {
    const all = [...read(f).matchAll(/<svg data-i="(\w+)"[^>]*>(.*?)<\/svg>/g)];
    assert.ok(all.length, `${f} has no icons`);
    for (const [, k, shape] of all) assert.equal(shape, SHAPES[k], `${f}: ${k} is stale, run dev/icons.mjs`);
  }
});

test('every icon the code names exists', () => {
  for (const f of readdirSync(new URL('../js/', import.meta.url)).filter(f => f.endsWith('.js')))
    for (const [, k] of read('js/' + f).matchAll(/\bICON\.(\w+)/g)) assert.ok(ICON[k], `js/${f} uses ICON.${k}`);
});
