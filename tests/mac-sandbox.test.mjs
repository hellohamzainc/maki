import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../js/md.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('Mac bundle requests only sandbox, file selection, scoped bookmarks and network access', () => {
  const config = JSON.parse(read('src-tauri/tauri.macos.conf.json'));
  const plist = read('src-tauri/' + config.bundle.macOS.entitlements);
  const keys = [...plist.matchAll(/<key>([^<]+)<\/key>/g)].map(m => m[1]);
  assert.deepEqual(keys.sort(), [
    'app-sandbox', 'files.user-selected.read-write', 'files.bookmarks.app-scope',
    'network.client', 'network.server',
  ].map(k => 'com.apple.security.' + k).sort());
  assert.equal([...plist.matchAll(/<true\/>/g)].length, keys.length);
  assert.ok(read('src-tauri/src/auth.rs').includes('Server::http("127.0.0.1:0")'));
});

test('code examples in a Markdown document stay visible as text', () => {
  const html = render('# Notes\n\n<script>example()</script>\n\n```sh\necho hello\n```');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('echo hello'));
  assert.doesNotMatch(html, /<script|<iframe|<object/i);
});
