import { register } from 'node:module';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

register('./fakes/hooks.mjs', import.meta.url);
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; } };
Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true, writable: true });
globalThis.addEventListener = () => {};

const store = await import('../js/store.js');
const sync = await import('../js/sync.js');
const fb = await import('./fakes/firebase.mjs');
const disk = await import('./fakes/idb.mjs');

const turns = async (n = 30) => { for (let k = 0; k < n; k++) await new Promise(r => setImmediate(r)); };
const settle = async () => { await store.flush(); await turns(); };
const MIN = 60_000;
const theirs = (id, body, { skew = 0, from = fb.server.get(id), ...extra } = {}) => ({
  id, body, pinned: false, color: null, created: from?.created ?? Date.now(), deleted: false,
  updated: Math.max(Date.now() + skew, (from?.updated ?? 0) + 1), rev: (from?.rev ?? 0) + 1, ...extra,
});
const serverDocs = () => [...fb.server.values()];

async function boot(cached = serverDocs()) {
  sync.start();
  while (!fb.listening()) await turns(1);
  await fb.emit(cached, true);
  await fb.emit(serverDocs(), false);
  await turns();
}
async function relaunch() {
  await store.flush();
  const cached = serverDocs();
  sync.disable(); sync.enable();
  store.clear();
  await store.load();
  return cached;
}

sync.wire();
await boot([]);
after(() => sync.disable());

test('another device whose clock runs ahead: edits here still reach it', async () => {
  const n = store.create({ body: '# Skew\n\nfrom here' });
  await settle();
  fb.server.set(n.id, theirs(n.id, '# Skew\n\nfrom a fast clock', { skew: 10 * MIN }));
  await fb.emit([fb.server.get(n.id)], false);
  await settle();
  const replaced = fb.server.get(n.id).updated;
  store.update(n.id, { body: '# Skew\n\nedited here' });
  await settle();
  assert.equal(fb.server.get(n.id).body, '# Skew\n\nedited here');
  assert.ok(fb.server.get(n.id).updated > replaced, 'this device wrote an older timestamp over a newer one');
});

test('another device whose clock runs ahead: an offline edit here survives a restart', async () => {
  const n = store.create({ body: '# Ahead\n\nv1' });
  await settle();
  fb.server.set(n.id, theirs(n.id, '# Ahead\n\nv2 from a fast clock', { skew: 30 * MIN }));
  await fb.emit([fb.server.get(n.id)], false);
  await settle();
  assert.equal(store.notes.get(n.id).body, '# Ahead\n\nv2 from a fast clock');

  navigator.onLine = false;
  store.update(n.id, { body: '# Ahead\n\nv3 typed offline' });
  await settle();
  navigator.onLine = true;
  const cached = await relaunch();
  await boot(cached);
  await settle();
  assert.equal(store.notes.get(n.id).body, '# Ahead\n\nv3 typed offline', 'offline edit was overwritten on reconnect');
  assert.equal(fb.server.get(n.id).body, '# Ahead\n\nv3 typed offline', 'offline edit never reached the server');
});

test('a note with a far-future timestamp still takes local edits', async () => {
  const n = store.create({ body: '# Future\n\nv1' });
  await settle();
  fb.server.set(n.id, theirs(n.id, '# Future\n\nv2', { skew: 1e15 }));
  await fb.emit([fb.server.get(n.id)], false);
  await settle();
  store.update(n.id, { body: '# Future\n\nv3 local' });
  await settle();
  assert.equal(fb.server.get(n.id).body, '# Future\n\nv3 local');
  assert.ok(Number.isSafeInteger(store.notes.get(n.id).updated));
});

test('purged on another device: the trashed copy here goes too and does not come back', async () => {
  const n = store.create({ body: '# Secret\n\nplease forget me' });
  await settle();
  store.remove(n.id);
  await settle();
  assert.equal(fb.server.get(n.id).deleted, true);
  const last = fb.server.get(n.id);
  fb.server.delete(n.id);
  await fb.emit([{ ...last, _type: 'removed' }], false);
  await settle();
  await boot(await relaunch());
  await settle();
  assert.equal(fb.server.has(n.id), false, 'a purged note was pushed back to the server');
  assert.equal(store.notes.has(n.id), false, 'a purged note stays in this device’s trash');
});

test('purging here leaves a tombstone on the server, not a bare delete', async () => {
  const n = store.create({ body: '# Gone\n\nbye' });
  await settle();
  store.remove(n.id);
  store.purge(n.id);
  await settle();
  const doc = fb.server.get(n.id);
  assert.equal(doc?.deleted, true);
  assert.equal(doc?.body, '');
});

test('purged elsewhere while this device was away: its live copy goes and never comes back', async () => {
  const n = store.create({ body: '# Template\n\n{{date}}' });
  await settle();
  const cached = await relaunch();
  fb.server.set(n.id, theirs(n.id, '', { deleted: true }));
  await boot(cached);
  await settle();
  assert.equal(store.notes.has(n.id), false, 'a note purged on another device is still here');
  await boot(await relaunch());
  await settle();
  assert.equal(store.notes.has(n.id), false, 'the purged note came back after a restart');
  assert.equal(fb.server.get(n.id).body, '', 'the purged note was pushed back to the server');
});

test('purged elsewhere but edited here since: the edit wins and goes back up', async () => {
  const n = store.create({ body: '# Busy\n\nv1' });
  await settle();
  navigator.onLine = false;
  store.update(n.id, { body: '# Busy\n\nv2 typed offline' });
  await settle();
  navigator.onLine = true;
  const cached = await relaunch();
  fb.server.set(n.id, theirs(n.id, '', { deleted: true }));
  await boot(cached);
  await settle();
  assert.equal(store.notes.get(n.id)?.body, '# Busy\n\nv2 typed offline');
  assert.equal(fb.server.get(n.id)?.body, '# Busy\n\nv2 typed offline');
});

test('deleted on the server while live here: the note is kept and restored', async () => {
  const n = store.create({ body: '# Keep\n\nstill needed' });
  await settle();
  const last = fb.server.get(n.id);
  fb.server.delete(n.id);
  await fb.emit([{ ...last, _type: 'removed' }], false);
  await settle();
  assert.equal(store.notes.get(n.id)?.body, '# Keep\n\nstill needed');
  await boot(await relaunch());
  await settle();
  assert.equal(fb.server.get(n.id)?.body, '# Keep\n\nstill needed');
});

test('a failed commit keeps the edit and the next push delivers it', async () => {
  const n = store.create({ body: '# Retry\n\nv1' });
  await settle();
  fb.faults.commit = 1;
  store.update(n.id, { body: '# Retry\n\nv2' });
  await settle();
  assert.equal(fb.server.get(n.id).body, '# Retry\n\nv1');
  assert.ok(sync.info().pending >= 1, 'the failed note is no longer pending');
  await sync.push();
  await turns();
  assert.equal(fb.server.get(n.id).body, '# Retry\n\nv2');
  assert.equal(sync.info().pending, 0);
});

test('an IndexedDB write that fails leaves the edit dirty and journalled', async () => {
  const n = store.create({ body: '# Disk\n\nv1' });
  await settle();
  const failed = [];
  const off = store.on((t, e) => t === 'save-failed' && failed.push(e));
  disk.faults.put = 1;
  store.update(n.id, { body: '# Disk\n\nv2' });
  await store.flush();
  off();
  assert.equal(failed.length, 1);
  assert.equal(disk.rows.get(n.id).body, '# Disk\n\nv1');
  assert.ok(store.isDirty(n.id));
  assert.ok(JSON.parse(localStorage.getItem('npplus.journal')).some(r => r.id === n.id && r.body === '# Disk\n\nv2'));
  await settle();
  assert.equal(disk.rows.get(n.id).body, '# Disk\n\nv2');
});

test('rapid edits while a push is in flight: the last one lands', async () => {
  const n = store.create({ body: '# Rapid\n\n0' });
  await settle();
  for (let k = 1; k <= 50; k++) {
    store.update(n.id, { body: '# Rapid\n\n' + k });
    if (k % 7 === 0) store.flush();
  }
  await settle(); await settle();
  assert.equal(fb.server.get(n.id).body, '# Rapid\n\n50');
  assert.equal(disk.rows.get(n.id).body, '# Rapid\n\n50');
});

test('hostile documents from the server are cleaned or ignored', async () => {
  const before = store.notes.size;
  await fb.emit([
    { _id: 'real-id', id: 'other-id', body: 'id does not match the doc', updated: Date.now() + 1 },
    { id: 'bad-body', body: { toString: 'x' }, updated: Date.now() + 1 },
    { id: 'num-body', body: 42, updated: Date.now() + 1 },
    { id: '../../etc', body: 'path id', updated: Date.now() + 1 },
    { id: 'x'.repeat(65), body: 'too long an id', updated: Date.now() + 1 },
  ], false);
  await settle();
  assert.equal(store.notes.size, before);
  const proto = JSON.parse('{"id":"proto","body":"# P","updated":' + (Date.now() + 1) + ',"__proto__":{"polluted":1},"pinned":"yes","color":"red;background:url(x)","folder":"a/\\u0000b/../c"}');
  await fb.emit([proto], false);
  await settle();
  const p = store.notes.get('proto');
  assert.equal({}.polluted, undefined);
  assert.equal(p.pinned, false);
  assert.equal(p.color, null);
  assert.equal(p.folder, 'a/b/../c');
  assert.equal(Object.getPrototypeOf(p), Object.prototype);
});


function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32);
}
const insertLine = (body, line, r) => {
  const lines = body.split('\n');
  const at = 1 + Math.floor(r() * lines.length);
  lines.splice(at, 0, line);
  return lines.join('\n');
};

const SKEWS = [0, -5 * MIN, 5 * MIN, -1, 3 * MIN, -60 * MIN, 24 * 60 * MIN, 1];
const RUNS = Array.from({ length: Number(process.env.NATINO_FUZZ) || 8 }, (_, k) => [k + 1, SKEWS[k % SKEWS.length]]);
for (const [seed, skew] of RUNS) {
  test(`fuzz seed ${seed}, other clock ${(skew / MIN).toFixed(2)} min: no line is lost`, async () => {
    const r = rng(seed * 7919);
    const ids = [];
    for (let k = 0; k < 4; k++) ids.push(store.create({ body: `# F${seed}-${k}\n\nstart` }).id);
    await settle();
    let blind = 0;
    const off = store.on((t, p) => { if (t === 'merged' && p.blind) blind++; });
    const written = new Set(), late = new Set();
    const lateBefore = new Map(), remoteLast = new Map();
    const deliver = async () => { if (late.size) await fb.emit([...late].map(i => fb.server.get(i)), false); late.clear(); lateBefore.clear(); };
    let tok = 0;
    for (let step = 0; step < 300; step++) {
      const id = ids[Math.floor(r() * ids.length)];
      const x = r();
      if (x < 0.35) {
        const line = `L${seed}-${++tok}`;
        written.add(line);
        store.update(id, { body: insertLine(store.notes.get(id).body, line, r) });
      } else if (x < 0.7) {
        await turns();
        const line = `R${seed}-${++tok}`;
        written.add(line);
        const cur = fb.server.get(id);
        fb.server.set(id, theirs(id, insertLine(cur.body, line, r), { skew }));
        remoteLast.set(id, fb.server.get(id));
        if (r() < 0.5) { late.add(id); if (!lateBefore.has(id)) lateBefore.set(id, cur); }
        else await fb.emit([fb.server.get(id)], false);
      } else if (x < 0.8) {
        await deliver();
      } else if (x < 0.93) {
        await store.flush();
      } else if (x < 0.97) {
        fb.faults.commit = 1;
      } else {
        await turns(3);
      }
      if (step % 17 === 0) await turns(2);
      if (step % 60 === 59) {
        fb.faults.commit = 0;
        const cached = (await relaunch()).map(d => (late.has(d.id) && remoteLast.get(d.id) === d ? lateBefore.get(d.id) : d));
        await boot(cached);
        late.clear();
        lateBefore.clear();
      }
    }
    fb.faults.commit = 0;
    await deliver();
    for (let round = 0; round < 6; round++) {
      await settle();
      await sync.push();
      await turns();
      await fb.emit(ids.map(i => fb.server.get(i)), false);
      await settle();
    }
    off();
    const everywhere = [...store.notes.values()].filter(n => !n.deleted).map(n => n.body).join('\n');
    const lost = [...written].filter(l => !new RegExp('(^|\\n)' + l + '(\\n|$)').test(everywhere));
    assert.deepEqual(lost, [], `${lost.length} of ${written.size} lines lost`);
    if (blind) return;
    const these = ids.map(i => store.notes.get(i).body).join('\n');
    const twice = [...written].filter(l => these.split('\n').filter(x => x === l).length > 1);
    assert.deepEqual(twice, [], `${twice.length} lines duplicated`);
    assert.ok(!/^==⇅ /m.test(these), 'a conflict was left in a note');
    for (const id of ids) assert.equal(fb.server.get(id).body, store.notes.get(id).body, 'server and device disagree on ' + id);
  });
}

test('a snapshot older than our own landed write is ignored, not merged as a delete', async () => {
  const n = store.create({ body: '# Late\n\none' });
  await settle();
  fb.server.set(n.id, theirs(n.id, '# Late\n\none\ntwo'));
  const stale = structuredClone(fb.server.get(n.id));
  await fb.emit([stale], false);
  await settle();
  store.update(n.id, { body: '# Late\n\none\ntwo\nmine' });
  await settle();
  assert.equal(fb.server.get(n.id).body, '# Late\n\none\ntwo\nmine');
  store.update(n.id, { body: '# Late\n\nfirst\none\ntwo\nmine' });
  await fb.emit([stale], false);
  await settle();
  assert.equal(store.notes.get(n.id).body, '# Late\n\nfirst\none\ntwo\nmine');
  assert.equal(fb.server.get(n.id).body, '# Late\n\nfirst\none\ntwo\nmine');
});

test('a new version stamped below ours (another device on an older release) is still taken', async () => {
  const n = store.create({ body: '# Low\n\none' });
  await settle();
  store.update(n.id, { body: '# Low\n\none\nmine' });
  await settle();
  const ours = fb.server.get(n.id);
  assert.equal(ours.body, '# Low\n\none\nmine');
  fb.server.set(n.id, { ...ours, body: '# Low\n\none\nmine\ntheirs', updated: ours.updated - 5000, rev: ours.rev + 1 });
  await fb.emit([fb.server.get(n.id)], false);
  await settle();
  assert.equal(store.notes.get(n.id).body, '# Low\n\none\nmine\ntheirs');
  assert.equal(fb.server.get(n.id).body, '# Low\n\none\nmine\ntheirs');
  assert.ok(fb.server.get(n.id).updated > ours.updated, 'taken but not stamped past the version it replaced');
});

test('same, while this device has an unpushed edit: both kept', async () => {
  const n = store.create({ body: '# Low2\n\none\n\ntwo' });
  await settle();
  const ours = fb.server.get(n.id);
  store.update(n.id, { body: '# Low2\n\none here\n\ntwo' });
  fb.server.set(n.id, { ...ours, body: '# Low2\n\none\n\ntwo there', updated: ours.updated - 5000, rev: ours.rev + 1 });
  await fb.emit([fb.server.get(n.id)], false);
  await settle();
  assert.equal(store.notes.get(n.id).body, '# Low2\n\none here\n\ntwo there');
  assert.equal(fb.server.get(n.id).body, '# Low2\n\none here\n\ntwo there');
});

test('restart: a cached version this device never took in is not the base of its offline edit', async () => {
  const n = store.create({ body: '# Cache\n\none\n\ntwo' });
  await settle();
  navigator.onLine = false;
  store.update(n.id, { body: '# Cache\n\none here\n\ntwo' });
  await settle();
  fb.server.set(n.id, theirs(n.id, '# Cache\n\none\n\ntwo there'));
  navigator.onLine = true;
  const cached = await relaunch();
  await boot(cached);
  await settle();
  await settle();
  for (const where of [store.notes.get(n.id).body, fb.server.get(n.id).body]) {
    assert.match(where, /one here/);
    assert.match(where, /two there/);
  }
});

test('another device wrote first and it has not reached this one yet: ours merges instead of replacing it', async () => {
  const n = store.create({ body: '# Race\n\nbase' });
  await settle();
  fb.server.set(n.id, theirs(n.id, '# Race\n\nbase\ntheirs'));
  store.update(n.id, { body: '# Race\n\nmine\nbase' });
  await settle();
  await settle();
  for (const where of [store.notes.get(n.id).body, fb.server.get(n.id).body]) {
    assert.match(where, /mine/);
    assert.match(where, /theirs/);
  }
});

test('another device writes between our read and our commit: the commit reruns and merges', async () => {
  const n = store.create({ body: '# Cross\n\nbase' });
  await settle();
  fb.faults.race = attempt => { if (!attempt) fb.server.set(n.id, theirs(n.id, '# Cross\n\nbase\ntheirs')); };
  store.update(n.id, { body: '# Cross\n\nmine\nbase' });
  await settle();
  fb.faults.race = null;
  await settle();
  assert.equal(fb.server.get(n.id).body, '# Cross\n\nmine\nbase\ntheirs');
  assert.equal(store.notes.get(n.id).body, '# Cross\n\nmine\nbase\ntheirs');
});

test('purged while signed out: the note is buried once sync is back, not pulled down again', async () => {
  const n = store.create({ body: '# Offline purge\n\nbye' });
  await settle();
  const cached = serverDocs();
  sync.disable();
  store.remove(n.id);
  store.purge(n.id);
  await settle();
  assert.equal(fb.server.get(n.id).deleted, false);
  sync.enable();
  await boot(cached);
  await settle();
  assert.equal(store.notes.has(n.id), false, 'the purged note came back from the server');
  assert.equal(fb.server.get(n.id).deleted, true);
  assert.equal(fb.server.get(n.id).body, '');
  await boot(await relaunch());
  await settle();
  assert.equal(store.notes.has(n.id), false, 'the purged note came back after a restart');
});

test('purged here while another device edited it unseen: the edit wins and the note comes back', async () => {
  const n = store.create({ body: '# Shared\n\nv1' });
  await settle();
  const revived = [];
  const off = store.on((type, id) => type === 'revived' && revived.push(id));
  fb.server.set(n.id, theirs(n.id, '# Shared\n\nv2 from elsewhere'));
  store.remove(n.id);
  store.purge(n.id);
  await settle();
  await settle();
  off();
  assert.equal(fb.server.get(n.id).body, '# Shared\n\nv2 from elsewhere');
  assert.equal(store.notes.get(n.id)?.body, '# Shared\n\nv2 from elsewhere');
  assert.deepEqual(revived, [n.id]);
});

test('no common version and one side only added lines: the fuller one is kept, no conflicted copy', async () => {
  const copies = () => [...store.notes.values()].filter(x => x.title.includes('conflicted copy')).length;
  const before = copies();
  const n = store.create({ body: '# Grow\n\none\ntwo' });
  fb.server.set(n.id, theirs(n.id, '# Grow\n\none\ntwo\nthree', { from: null }));
  await fb.emit([fb.server.get(n.id)], false);
  await settle();
  assert.equal(store.notes.get(n.id).body, '# Grow\n\none\ntwo\nthree');
  assert.equal(fb.server.get(n.id).body, '# Grow\n\none\ntwo\nthree');
  assert.equal(copies(), before);
});

test('joining an account: notes the same as ones already in it are not duplicated', async () => {
  fb.server.set('welcome1', theirs('welcome1', '# Welcome\n\nhello', { from: null }));
  const cached = await relaunch();
  const twin = store.create({ body: '# Welcome\n\nhello\n' });
  const own = store.create({ body: '# Only on this device' });
  await store.flush();
  localStorage.removeItem('npplus.first-sync.u1');
  await boot(cached);
  await settle();
  assert.equal(store.notes.has(twin.id), false);
  assert.equal(fb.server.has(twin.id), false);
  assert.equal(store.notes.get('welcome1')?.body, '# Welcome\n\nhello');
  assert.equal(fb.server.get(own.id)?.body, '# Only on this device');
});

test('a big change from elsewhere takes a safety copy before it lands', async () => {
  const ids = Array.from({ length: 25 }, (_, k) => store.create({ body: '# Bulk ' + k }).id);
  await settle();
  const seen = [];
  sync.setBulkHook(async n => seen.push([n, ids.filter(id => store.notes.has(id)).length]));
  for (const id of ids) fb.server.set(id, theirs(id, '', { deleted: true }));
  await fb.emit(ids.map(id => fb.server.get(id)), false);
  await settle();
  sync.setBulkHook(async () => {});
  assert.deepEqual(seen, [[25, 25]]);
  assert.ok(ids.every(id => !store.notes.has(id)));
});
