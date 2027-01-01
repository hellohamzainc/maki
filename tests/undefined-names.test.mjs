import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const at = p => fileURLToPath(new URL(p, import.meta.url));
const scan = files => execFileSync(process.execPath, ['--expose-internals', at('./fakes/undefined-names.cjs'), ...files], { encoding: 'utf8' }).trim();

test('no script uses a name that no longer exists', () => {
  const dir = mkdtempSync(join(tmpdir(), 'maki-'));
  try {
    writeFileSync(join(dir, 'a.js'), 'export const f = () => { if (gone) return 1; };');
    assert.match(scan([join(dir, 'a.js')]), /gone$/, 'the scan itself works');
  } finally { rmSync(dir, { recursive: true }); }
  assert.equal(scan([...readdirSync(at('../js')).filter(f => f.endsWith('.js')).map(f => at('../js/' + f)), at('../sw.js')]), '');
});
