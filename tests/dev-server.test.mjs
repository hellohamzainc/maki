import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';

const PORT = 40000 + Math.floor(Math.random() * 20000);
let server;
before(async () => {
  server = spawn(process.execPath, [fileURLToPath(new URL('../dev/static-server.mjs', import.meta.url))], { env: { ...process.env, PORT: String(PORT) } });
  await new Promise((res, rej) => { server.stdout.on('data', d => String(d).includes('dev server') && res()); server.on('exit', rej); });
});
after(() => server.kill());

const get = (path, method = 'GET', headers = {}) => new Promise((res, rej) => {
  const req = request({ host: '127.0.0.1', port: PORT, path, method, headers }, r => {
    let body = '';
    r.on('data', c => (body += c)).on('end', () => res({ status: r.statusCode, headers: r.headers, body }));
  });
  req.on('error', rej);
  req.end();
});

test('serves the app with security headers', async () => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /^text\/html/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['x-frame-options'], 'DENY');
  assert.equal(r.headers['referrer-policy'], 'no-referrer');
  assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/);
});

test('path traversal never escapes the repo', async () => {
  for (const p of ['/../../../../etc/passwd', '/..%2f..%2f..%2f..%2fetc%2fpasswd', '/%2e%2e/%2e%2e/%2e%2e/etc/passwd', '/..\\..\\..\\etc\\passwd',
    '/%2e%2e%5c%2e%2e%5cetc%5cpasswd', '/js/../../../../../etc/hosts', '/%c0%ae%c0%ae/%c0%ae%c0%ae/etc/passwd', '//etc/passwd', '/etc/passwd']) {
    const r = await get(p);
    assert.ok([400, 403, 404].includes(r.status), `${p} -> ${r.status}`);
    assert.doesNotMatch(r.body, /root:|localhost/, p);
  }
});

test('dotfiles and dot-directories are never served', async () => {
  for (const p of ['/.git/config', '/.git/HEAD', '/.claude/launch.json', '/.gitignore', '/js/.hidden.js', '/%2egit/config', '/.%67it/config', '/src-tauri/.gitignore'])
    assert.equal((await get(p)).status, 404, p);
});

test('only known file types; no source maps, keys or build output by extension', async () => {
  for (const p of ['/firestore.rules', '/src-tauri/src/lib.rs', '/src-tauri/Cargo.toml', '/CLAUDE.md', '/dev/release.mjs.map', '/natino.key'])
    assert.equal((await get(p)).status, 404, p);
});

test('only GET and HEAD', async () => {
  for (const m of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'TRACE']) assert.equal((await get('/index.html', m)).status, 405, m);
  const head = await get('/index.html', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
});

test('malformed requests are rejected, not crashes', async () => {
  for (const p of ['/%', '/%E0%A4%A', '/a%00b.js', '/index.html%00.png', '/' + 'a/'.repeat(2000)])
    assert.ok([400, 404].includes((await get(p)).status), p);
  assert.equal((await get('/')).status, 200, 'still serving afterwards');
});
