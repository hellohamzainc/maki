import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const rules = read('firestore.rules');
const html = read('index.html');
const quick = read('quick.html');
const authRs = read('src-tauri/src/auth.rs');
const syncJs = read('js/sync.js');


const blocks = [...rules.matchAll(/match (\/users\/\{userId\}\/[^\s{]+(?:\{[^}]+\})?)\s*\{([\s\S]*?)\n    \}/g)].map(m => ({ path: m[1], body: m[2] }));

test('rules: everything outside the listed paths is denied', () => {
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.doesNotMatch(rules, /allow[^;]*:\s*if true/);
  for (const allow of rules.match(/allow [^;]+;/g)) assert.match(allow, /^allow [a-z, ]+: if /, 'an allow with no condition: ' + allow);
});

test('rules: every user path requires the signed-in owner', () => {
  assert.ok(blocks.length >= 4, 'found the user paths');
  for (const b of blocks)
    for (const allow of b.body.match(/allow [^;]+;/g) || [])
      assert.match(allow, /owner\(userId\)/, `${b.path}: ${allow.replace(/\s+/g, ' ')}`);
  assert.match(rules, /function owner\(userId\)\s*\{\s*return request\.auth != null && request\.auth\.uid == userId;/);
});

test('rules: note documents are shape-checked and size-capped', () => {
  const v = rules.slice(rules.indexOf('function validNote'), rules.indexOf('function validVault'));
  assert.match(v, /noteId\.matches\('\^\[A-Za-z0-9_-\]\{1,64\}\$'\)/);
  assert.match(v, /d\.keys\(\)\.hasOnly\(/);
  assert.match(v, /d\.id == noteId/);
  assert.match(v, /d\.body is string && d\.body\.size\(\) <= \d+/);
  assert.match(rules, /match \/users\/\{userId\}\/notes\/\{noteId\}\s*\{\s*allow read, delete: if owner\(userId\);\s*allow create, update: if owner\(userId\) && validNote\(noteId\);/);
});

test('rules: the vault descriptor cannot be weakened below 100k PBKDF2 rounds', () => {
  assert.match(rules, /d\.iterations is int && d\.iterations >= 100000/);
  assert.match(rules, /d\.v == 2/);
});

test('rules: signals are create-only (no one rewrites another device’s offer)', () => {
  const sig = blocks.find(b => b.path.includes('/signal/'));
  assert.ok(sig);
  assert.doesNotMatch(sig.body, /update/);
  assert.match(sig.body, /data\.size\(\) <= \d+/);
});


const csp = page => Object.fromEntries(/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page)[1]
  .split(';').map(s => s.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));

for (const [name, page] of [['index.html', html], ['quick.html', quick]]) {
  test(`${name}: CSP forbids inline script, eval, plugins, base and form hijacks`, () => {
    const p = csp(page);
    const script = p['script-src'] || p['default-src'];
    assert.ok(!script.includes("'unsafe-inline'") && !script.includes("'unsafe-eval'"), script.join(' '));
    assert.deepEqual(p['object-src'], ["'none'"]);
    assert.deepEqual(p['base-uri'], ["'none'"]);
    if (p['form-action']) assert.deepEqual(p['form-action'], ["'none'"]);
    assert.ok(!(p['default-src'] || []).includes('*'));
    for (const src of Object.values(p).flat()) assert.ok(!/^(https?:|\*)$/.test(src) || src === 'https:', src);
  });
}

test('index.html: connections go only to Firebase/Google and the Tauri bridge', () => {
  for (const host of csp(html)['connect-src'])
    assert.match(host, /^('self'|ipc:|http:\/\/ipc\.localhost|https:\/\/\*\.googleapis\.com|https:\/\/\*\.firebaseio\.com|wss:\/\/\*\.firebaseio\.com|https:\/\/www\.gstatic\.com|https:\/\/apis\.google\.com)$/, host);
});


const importMap = page => /<script type="importmap">([\s\S]*?)<\/script>/.exec(page)[1];

test('the import map’s CSP hash matches it, in the app and in the desktop sign-in page', () => {
  const hash = s => "'sha256-" + createHash('sha256').update(s).digest('base64') + "'";
  const mapHash = hash(importMap(html));
  assert.ok(csp(html)['script-src'].includes(mapHash), 'index.html CSP does not allow its own import map: sign-in breaks');
  const signIn = /const HTML: &str = r#"([\s\S]*?)"#;/.exec(authRs)[1];
  assert.ok(authRs.includes(mapHash.slice(1, -1)), 'auth.rs CSP does not allow its import map');
  assert.equal(importMap(signIn), importMap(html), 'the app and the desktop sign-in pin different SDK files');
});

test('every Firebase module the app loads is pinned by integrity, at one version', () => {
  const pins = JSON.parse(importMap(html)).integrity;
  const version = /firebasejs\/([\d.]+)\//.exec(syncJs)[1];
  for (const mod of ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js']) {
    const url = `https://www.gstatic.com/firebasejs/${version}/${mod}`;
    assert.match(pins[url] || '', /^sha384-[A-Za-z0-9+/]{64}$/, url);
  }
  const versions = new Set([...html.matchAll(/firebasejs\/([\d.]+)\//g), ...authRs.matchAll(/firebasejs\/([\d.]+)\//g)].map(m => m[1]));
  assert.deepEqual([...versions], [version]);
});
