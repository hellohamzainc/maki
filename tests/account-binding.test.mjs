import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
register('./fakes/hooks.mjs', { parentURL: import.meta.url, data: { real: ['crypto'] } });
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
Object.defineProperty(navigator, 'onLine', { value: true, writable: true });
globalThis.addEventListener = () => {};
const sync = await import('../js/sync.js');
const fb = await import('./fakes/firebase.mjs');
const wait = ms => new Promise(r => setTimeout(r, ms));
let asked = 0;
sync.setSwitchHandler(async () => { asked++; return true; });
sync.wire();
fb.auth.currentUser.isAnonymous = false;

for (const [name, config] of [['the built-in project', null], ['a custom project', { apiKey: 'k', projectId: 'my-own-project' }]])
  test(`${name}: a different account asks before anything syncs`, async () => {
    asked = 0;
    config ? mem.set('npplus.firebase', JSON.stringify(config)) : mem.delete('npplus.firebase');
    mem.set('npplus.sync-owner', 'someone-else');
    await sync.start();
    await wait(30);
    assert.equal(asked, 1);
    assert.equal(mem.get('npplus.sync-owner'), 'someone-else');
  });
