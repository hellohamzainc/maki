import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
register('./fakes/hooks.mjs', { parentURL: import.meta.url, data: { real: ['crypto'] } });
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k,v) => mem.set(k,v), removeItem: k => mem.delete(k) };
const vault = await import('../js/crypto.js');
const disk = await import('./fakes/idb.mjs');
const history = await import('../js/history.js');
const attach = await import('../js/attach.js');
await vault.setup('four unrelated test words');

test('a failed conversion preserves unreadable history and snapshots and permits retry', async () => {
  const data = 'np2:unreadable';
  await disk.putVersion({ key: 'a', data });
  await disk.putSnapshot({ id: 's' }, { id: 's', data });
  await assert.rejects(history.reseal(true), /version/);
  assert.equal(disk.versions.get('a').data, data);
  await disk.putVersion({ key: 'a', data: 'saved version' });
  await assert.rejects(history.reseal(true), /snapshot/);
  assert.equal(disk.snaps.get('s').row.data, data);
  await disk.putSnapshot({ id: 's' }, { id: 's', data: 'saved snapshot' });
  await history.reseal(true);
  assert.ok(vault.isEnvelope(disk.versions.get('a').data));
  assert.ok(vault.isEnvelope(disk.snaps.get('s').row.data));
  await history.reseal(false);
  assert.equal(disk.versions.get('a').data, 'saved version');
  assert.equal(disk.snaps.get('s').row.data, 'saved snapshot');
});

test('attachment failures reach the caller and the original remains available', async () => {
  await disk.putBlob({ id: 'a', m: 'np2:unreadable' });
  await assert.rejects(attach.reseal(true), /attachment/);
  assert.equal(disk.blobs.get('a').m, 'np2:unreadable');
});
