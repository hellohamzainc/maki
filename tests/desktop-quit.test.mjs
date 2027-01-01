import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
register('./fakes/hooks.mjs', { parentURL: import.meta.url, data: { stub: ['ui'] } });
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {};
globalThis.requestAnimationFrame = fn => setTimeout(fn, 0);
const el = new Proxy({}, { get: (t, k) => t[k] ?? { add() {}, toggle() {}, contains: () => false }, set: (t, k, v) => (t[k] = v, true) });
globalThis.document = { getElementById: () => el, documentElement: el };
const calls = [], heard = {};
const win = { onCloseRequested() {}, setTitle: async () => {}, hide: async () => {} };
globalThis.window = { __TAURI__: {
  core: { invoke: async name => { calls.push(name); return []; } },
  event: { listen: (name, fn) => { heard[name] = fn; } },
  window: { getCurrentWindow: () => win }, webview: { getCurrentWebview: () => ({ setZoom: async () => {} }) },
  app: { getVersion: async () => '0' }, autostart: { isEnabled: async () => false },
} };
const desktop = await import('../js/desktop.js');

test('quit works on the welcome and lock screens, before the app is open', async () => {
  desktop.listenForQuit();
  await heard['maki-quit']();
  assert.deepEqual(calls, ['quit_app']);
});

test('a failed clean-up is no reason to stay open', async () => {
  calls.length = 0;
  desktop.bind({ onNew() {}, onFiles() {}, beforeQuit: async () => { throw new Error('made up'); } });
  await heard['maki-quit']();
  assert.equal(calls.filter(c => c === 'quit_app').length, 1);
});

test('quit saves, cleans up and then really quits', async () => {
  desktop.bind({ onNew() {}, onFiles() {}, beforeQuit: async () => calls.push('cleanup') });
  calls.length = 0;
  await desktop.quit();
  assert.deepEqual(calls.filter(c => /cleanup|quit/.test(c)), ['cleanup', 'quit_app']);
  assert.ok(heard['maki-quit'], 'the tray and Cmd+Q take the same path');
});
