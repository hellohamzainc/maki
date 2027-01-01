import * as idb from './idb.js';
import * as vault from './crypto.js';
import * as store from './store.js';

const GAP = 5 * 60 * 1000;
const ELSEWHERE = 'From another device';
const EVERY = 'npplus.snap-every';
const last = new Map();
const doomed = new Set();
let doomTimer = 0;
let onChange = () => {};
let onVersion = () => {};
export const setVersionHook = fn => (onVersion = fn);

export const setChangeHook = fn => (onChange = fn);
export const every = () => { const v = localStorage.getItem(EVERY); return v === null ? 6 : +v || 0; };
export const setEvery = h => { try { localStorage.setItem(EVERY, String(h)); } catch {} };

const vctx = key => vault.ctx('versions', key, 'record');
const sctx = id => vault.ctx('snapshots', id, 'record');
const locked = () => vault.isEnabled() && !vault.isUnlocked();
const pack = (text, ctx) => vault.isEnabled() ? vault.sealText(text, ctx) : text;
const unpack = (data, ctx) => vault.isEnvelope(data) ? vault.openText(data, ctx) : data;
const blank = body => !body.replace(/^#{1,6}[ \t]*$/gm, '').trim();
const keyOf = (id, at) => id + ':' + Math.max(0, at).toString(36).padStart(9, '0');
const atOf = key => parseInt(key.slice(key.lastIndexOf(':') + 1), 36);

function bucket(at, now) {
  const age = now - at;
  return age < 864e5 ? 'a' + at : age < 7 * 864e5 ? 'h' + Math.floor(at / 36e5)
    : age < 90 * 864e5 ? 'd' + Math.floor(at / 864e5) : 'w' + Math.floor(at / 6048e5);
}

const thin = (ats, cap) => {
  const now = Date.now(), seen = new Set();
  return new Set([...ats].sort((a, b) => b - a).filter((at, i) => i < cap && !seen.has(bucket(at, now)) && seen.add(bucket(at, now))));
};

export async function capture(rec, force = false, label = '') {
  if (!rec || typeof rec.body !== 'string' || blank(rec.body) || locked()) return;
  if (!force && Date.now() - (last.get(rec.id) || 0) < GAP) return;
  last.set(rec.id, Date.now());
  const key = keyOf(rec.id, rec.updated || Date.now());
  const data = await pack(JSON.stringify({ body: rec.body, folder: rec.folder || '', pinned: !!rec.pinned, ...label ? { label } : {} }), vctx(key));
  await idb.putVersion({ key, note: rec.id, at: atOf(key), data });
  const keys = await idb.versionKeys(rec.id);
  const keep = thin(keys.map(atOf), 200);
  const drop = keys.filter(k => !keep.has(atOf(k)));
  if (drop.length) await idb.deleteVersions(drop);
  onVersion(rec.id);
}

export async function versions(id, limit = Infinity) {
  const rows = (await idb.versionsOf(id)).sort((a, b) => b.at - a.at).slice(0, limit);
  const out = [];
  for (const r of rows) {
    try { out.push({ key: r.key, at: r.at, ...JSON.parse(await unpack(r.data, vctx(r.key))) }); }
    catch { out.push({ key: r.key, at: r.at, sealed: true }); }
  }
  return out;
}

// The texts this note itself has had. A copy that was only merged in, and perhaps undone, was never one of them.
export const own = async id => (await versions(id, 60)).filter(v => typeof v.body === 'string' && v.label !== ELSEWHERE);

async function forget() {
  doomTimer = 0;
  const ids = [...doomed];
  doomed.clear();
  const keys = [];
  for (const id of ids) keys.push(...await idb.versionKeys(id));
  if (keys.length) await idb.deleteVersions(keys);
}

export const list = async () => (await idb.snapshots()).sort((a, b) => b.at - a.at);

export async function snapshot(kind = 'manual', label = '') {
  if (locked()) return null;
  await store.flush();
  const notes = [...store.notes.values()].map(store.plain);
  if (!notes.length) return null;
  const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const text = JSON.stringify(notes);
  const meta = {
    id, at: Date.now(), kind, label: String(label).slice(0, 80), bytes: text.length,
    count: notes.filter(n => !n.deleted).length, trash: notes.filter(n => n.deleted).length,
    upto: Math.max(...notes.map(n => n.updated)),
  };
  await idb.putSnapshot(meta, { id, data: await pack(text, sctx(id)) });
  await prune();
  onChange();
  return meta;
}

async function prune() {
  const all = await list();
  const auto = all.filter(s => s.kind !== 'manual');
  const keep = thin(auto.map(s => s.at), 30);
  const drop = auto.filter((s, i) => i >= 3 && !keep.has(s.at)).map(s => s.id);
  if (drop.length) await idb.deleteSnapshots(drop);
}

export async function read(id) {
  const row = await idb.snapData(id);
  if (!row) throw new Error('That snapshot is gone.');
  const notes = JSON.parse(await unpack(row.data, sctx(id)));
  if (!Array.isArray(notes)) throw new Error('That snapshot is damaged.');
  return notes;
}

export async function remove(id) {
  await idb.deleteSnapshots([id]);
  onChange();
}

export async function restore(id) {
  const notes = (await read(id)).map(store.clean).filter(Boolean);
  const snap = (await list()).find(s => s.id === id);
  await snapshot('safety', 'Before restoring ' + new Date(snap?.at || Date.now()).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
  const keep = new Map(notes.map(n => [n.id, n]));
  let changed = 0;
  for (const n of [...store.notes.values()]) if (!keep.has(n.id) && !n.deleted) { store.remove(n.id); changed++; }
  for (const r of notes) {
    const cur = store.notes.get(r.id);
    if (!cur) {
      store.create({ ...r, updated: Date.now() });
      if (r.deleted) store.remove(r.id);
      changed++;
      continue;
    }
    const color = r.color || null;
    if (cur.body === r.body && cur.deleted === r.deleted && cur.pinned === r.pinned && cur.folder === r.folder && (cur.color || null) === color) continue;
    if (cur.deleted !== r.deleted) r.deleted ? store.remove(r.id) : store.restore(r.id);
    store.update(r.id, { body: r.body, pinned: r.pinned, folder: r.folder, color });
    changed++;
  }
  await store.flush();
  return changed;
}

export async function due() {
  const h = every();
  if (!h || locked() || !store.notes.size) return;
  const lastAuto = (await list()).find(s => s.kind === 'auto');
  const upto = Math.max(...[...store.notes.values()].map(n => n.updated));
  if (lastAuto && (Date.now() - lastAuto.at < h * 36e5 || lastAuto.upto >= upto)) return;
  await snapshot('auto');
}

export async function reseal(on) {
  const vs = await idb.allVersions(), out = [], bad = [];
  for (const v of vs) {
    try {
      const text = await unpack(v.data, vctx(v.key));
      out.push({ ...v, data: on ? await vault.sealText(text, vctx(v.key)) : text });
    } catch { bad.push(v.key); }
  }
  if (out.length) await idb.putVersions(out);
  if (bad.length) throw new Error('Could not convert every note version. Originals retained.');
  const snaps = await idb.allSnapData(), rows = [], gone = [];
  for (const s of snaps) {
    try {
      const text = await unpack(s.data, sctx(s.id));
      rows.push({ id: s.id, data: on ? await vault.sealText(text, sctx(s.id)) : text });
    } catch { gone.push(s.id); }
  }
  if (rows.length) await idb.putSnapData(rows);
  if (gone.length) throw new Error('Could not convert every snapshot. Originals retained.');
}

export async function texts() {
  const out = [];
  for (const v of await idb.allVersions()) out.push(await unpack(v.data, vctx(v.key)));
  for (const s of await idb.allSnapData()) out.push(await unpack(s.data, sctx(s.id)));
  return out;
}

export function init() {
  store.on((type, p) => {
    if (type === 'editing') capture(p).catch(err => console.error(err));
    else if (type === 'merging') {
      capture(p.mine, true, 'This device, before merging').catch(err => console.error(err));
      capture(p.theirs, true, ELSEWHERE).catch(err => console.error(err));
    }
    else if (type === 'cleared') last.clear();
    else if (type === 'purged') {
      doomed.add(p.id);
      clearTimeout(doomTimer);
      doomTimer = setTimeout(() => forget().catch(err => console.error(err)), 1500);
    }
  });
  setInterval(() => due().catch(err => console.error(err)), 10 * 60 * 1000);
}
