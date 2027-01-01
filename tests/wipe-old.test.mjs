import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// What wipeOld does to the file was measured in WebKit; this holds the order it depends on.
test('old readable text is cleared after everything is sealed and before the migration counts as done', () => {
  const body = /async function sealLocalData\(\) \{([\s\S]*?)\n\}/.exec(read('js/main.js'))[1];
  const at = ['rewriteAll', 'history.reseal(true)', 'attach.reseal(true)', 'wipeOld()', 'wipeLocal()', 'removeItem(MIGRATION)'].map(s => body.indexOf(s));
  assert.ok(at.every(i => i >= 0), at.join());
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test('the rows leave, the filler and the rows return in one transaction, then the log is emptied', () => {
  const src = read('js/idb.js'), body = src.slice(src.indexOf('export async function wipeOld'), src.indexOf('export const deleteBlobs'));
  assert.equal(body.match(/\.transaction\(/g).length, 1);
  assert.ok(body.indexOf('.clear()') < body.indexOf('now.close()'));
  assert.match(body, /setTimeout\(r, 400\)\)\.then\(open\)/);
});

test('the localStorage filler shrinks to fit, holds until saved and never stays behind', async () => {
  const mem = new Map([['npplus.ui', 'x']]), seen = [];
  globalThis.localStorage = {
    setItem: (k, v) => { if (v.length > 1200000) throw new DOMException('full', 'QuotaExceededError'); mem.set(k, v); seen.push(v.length); },
    removeItem: k => mem.delete(k),
  };
  const { wipeLocal } = await import('../js/idb.js');
  const run = wipeLocal();
  assert.ok(mem.has('npplus.wipe'));
  await run;
  assert.deepEqual(seen, [1150000]);
  assert.deepEqual([...mem.keys()], ['npplus.ui']);
});
