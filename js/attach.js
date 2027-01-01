import * as idb from './idb.js';
import * as vault from './crypto.js';

export const CHUNK = 64 * 1024;
export const MAX = 512 * 1024 * 1024;
const EXT = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
};
const MIME = { ...Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m])), bin: 'application/octet-stream' };
export const ID = /^[a-f0-9]{24}\.(png|jpg|gif|webp|avif|mp4|webm|mov|bin)$/;
const REF = /att:([a-f0-9]{24}\.(?:png|jpg|gif|webp|avif|mp4|webm|mov|bin))/g;

export const accepts = f => !!f && !!EXT[f.type];
export const ACCEPT = Object.keys(EXT).join(',');
export const typeOf = id => MIME[id.slice(id.lastIndexOf('.') + 1)];
export const refs = text => text && text.includes('att:') ? [...text.matchAll(REF)].map(m => m[1]) : [];

const mctx = id => vault.ctx('blobs', id, 'meta');
const cctx = (id, i) => vault.ctx('blobs', id, 'chunk' + i);
const sealing = () => vault.isEnabled();
const locked = () => vault.isEnabled() && !vault.isUnlocked();
const chunks = size => Math.max(1, Math.ceil(size / CHUNK));
const row = async id => (await idb.getBlob(id)) || null;
const own = b => b.byteOffset === 0 && b.byteLength === b.buffer.byteLength ? b : b.slice();

const packMeta = async (id, m, seal = sealing()) => seal ? vault.sealText(JSON.stringify(m), mctx(id)) : m;
const openMeta = async r => typeof r.m === 'string' ? JSON.parse(await vault.openText(r.m, mctx(r.id))) : r.m;

async function packChunk(id, i, bytes, seal = sealing()) {
  const key = idb.chunkKey(id, i);
  if (!seal) return { key, data: own(bytes) };
  const full = new Uint8Array(CHUNK);
  full.set(bytes);
  return { key, data: await vault.sealBytes(full, cctx(id, i)), s: 1 };
}

async function openChunk(id, i, c, size) {
  const b = c.s ? await vault.openBytes(c.data, cctx(id, i)) : new Uint8Array(c.data);
  return b.subarray(0, Math.max(0, Math.min(CHUNK, size - i * CHUNK)));
}


const urls = new Map();
const status = new Map();
const saving = new Map();
const loading = new Map();
let fetcher = id => setStatus(id, { s: 'off' });
let onAdded = () => {};
export const setFetcher = fn => (fetcher = fn);
export const setAddHook = fn => (onAdded = fn);

const LABEL = {
  saving: () => 'Saving…',
  loading: () => 'Loading…',
  off: () => 'On another device · turn on device sync in Settings',
  nosync: () => 'On another device · sign in to sync to fetch it',
  waiting: () => 'Waiting for the device that has it · open Natino there with Settings › Sync › attachments turned on',
  looking: () => 'Looking on your other devices…',
  locked: () => 'Paused while Natino is locked',
  queued: st => `Getting it from ${st.from}…`,
  connecting: st => `Connecting to ${st.from}…`,
  unreachable: st => st.why === 'silent' ? `${st.from} isn’t answering · retrying` : `Can’t connect to ${st.from} · retrying`,
  key: st => `${st.from} needs unlocking with the same passphrase`,
  absent: st => `Not on ${st.from} · it’s on a device that’s offline`,
  transfer: st => `Transferring ${st.pct || 0}%${st.from ? ' from ' + st.from : ''}`,
  broken: () => 'Could not open this file',
};
export const describe = st => LABEL[st?.s]?.(st) || '';
const xml = s => s.replace(/[&<>'"]/g, c => `&#${c.charCodeAt(0)};`);
const cut = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
const card = (text, sub) => { const lines = sub ? sub.split('|').slice(0, 3) : [], h = 44 + lines.length * 17; return 'data:image/svg+xml,' + encodeURIComponent(lines.length
  ? `<svg xmlns='http://www.w3.org/2000/svg' width='380' height='${h}'><rect x='.5' y='.5' width='379' height='${h - 1}' rx='8' fill='none' stroke='#9a968d' stroke-dasharray='4 3'/><text x='190' y='26' font-family='system-ui,sans-serif' font-size='12.5' fill='#6f6b63' text-anchor='middle'>${xml(cut(text, 58))}</text>${lines.map((l, i) => `<text x='190' y='${46 + i * 17}' font-family='system-ui,sans-serif' font-size='11' fill='#9a968d' text-anchor='middle'>${xml(cut(l, 62))}</text>`).join('')}</svg>`
  : `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='44'><rect x='.5' y='.5' width='299' height='43' rx='8' fill='none' stroke='#9a968d' stroke-dasharray='4 3'/><text x='150' y='27' font-family='system-ui,sans-serif' font-size='12' fill='#8a867d' text-anchor='middle'>${xml(text)}</text></svg>`); };

export const statusOf = id => status.get(id) || null;
export function setStatus(id, st) {
  if (st) status.set(id, st); else status.delete(id);
  for (const el of document.querySelectorAll(`[data-att="${id}"]`)) show(el);
}

function show(el) {
  const id = el.dataset.att;
  const url = urls.get(id);
  if (el.tagName === 'A') {
    const st = status.get(id);
    el.title = st ? [LABEL[st.s]?.(st), st.sub?.replaceAll('|', ' · ')].filter(Boolean).join(' · ') : 'Save ' + el.textContent;
    return el.classList.toggle('att-wait', !!st);
  }
  if (url) {
    if (el.getAttribute('src') !== url) el.src = url;
    el.removeAttribute('poster');
    el.classList.remove('att-wait');
    return;
  }
  const st = status.get(id) || { s: 'loading' };
  const ph = card(LABEL[st.s]?.(st) || 'Loading…', st.sub);
  if (el.tagName === 'VIDEO') { el.removeAttribute('src'); el.poster = ph; } else el.src = ph;
  el.classList.add('att-wait');
}

function resolve(el) {
  if (!ID.test(el.dataset.att || '')) return;
  show(el);
  if (el.tagName === 'A') return;
  if (!urls.has(el.dataset.att)) ensure(el.dataset.att);
}

export function watch(root = document.body) {
  new MutationObserver(recs => {
    for (const r of recs) for (const n of r.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.dataset.att) resolve(n);
      else if (n.firstElementChild) n.querySelectorAll('[data-att]').forEach(resolve);
    }
  }).observe(root, { childList: true, subtree: true });
  root.querySelectorAll('[data-att]').forEach(resolve);
}

export function forget() {
  urls.forEach(u => URL.revokeObjectURL(u));
  urls.clear();
  status.clear();
}


export function ensure(id) {
  if (urls.has(id)) return Promise.resolve(urls.get(id));
  if (!loading.has(id)) loading.set(id, load(id).catch(err => { console.error(err); return null; }).finally(() => loading.delete(id)));
  return loading.get(id);
}

async function load(id) {
  await saving.get(id);
  if (locked()) return null;
  const r = await row(id);
  if (!r?.done) { fetcher(id); return null; }
  let blob;
  try {
    const m = await openMeta(r);
    const rows = await idb.chunksOf(id);
    if (rows.length !== r.n || rows.some((c, i) => c.key !== idb.chunkKey(id, i))) throw new Error('Attachment is missing chunks.');
    const parts = [];
    for (let i = 0; i < rows.length; i++) parts.push(await openChunk(id, i, rows[i], m.size));
    blob = new Blob(parts, { type: m.type === 'video/quicktime' ? 'video/mp4' : m.type });
  } catch (err) {
    console.error(err);
    setStatus(id, { s: 'broken' });
    return null;
  }
  if (locked()) return null;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  setStatus(id, null);
  return url;
}

export const have = async id => !!(await row(id))?.done;

export async function info(id) {
  const r = await row(id);
  if (!r?.done) return null;
  return { n: r.n, m: await openMeta(r) };
}
export async function bytes(id) {
  const got = await info(id);
  if (!got) return null;
  const parts = [];
  for (let i = 0; i < got.n; i++) parts.push(await chunk(id, i, got.m));
  return { name: got.m.name, blob: new Blob(parts) };
}
export const restore = async (id, blob, name) => ID.test(id) && blob.size <= MAX && !locked() && !(await have(id)) && (await write(id, Object.assign(blob, { name })), true);
export async function chunk(id, i, m) {
  const c = await idb.getChunk(id, i);
  if (!c || c.key !== idb.chunkKey(id, i)) throw new Error('Missing chunk.');
  return openChunk(id, i, c, m.size);
}


const alt = name => { const s = String(name || '').replace(/[[\]()\n\r\\]/g, '').trim(); return s.length > 80 ? s.slice(0, 70) + '…' + s.slice(-9) : s; };
const randomId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

export function add(file) {
  if (file.size > MAX) throw new Error(`${file.name || 'That file'} is over ${MAX / 1048576} MB.`);
  if (locked()) throw new Error('Unlock first.');
  const media = accepts(file), id = randomId() + '.' + (media ? EXT[file.type] : 'bin');
  urls.set(id, URL.createObjectURL(file));
  const p = write(id, file).then(() => onAdded(id), err => { console.error(err); setStatus(id, { s: 'broken' }); });
  saving.set(id, p);
  p.finally(() => saving.delete(id));
  return `${media ? '!' : ''}[${alt(file.name) || (media ? '' : 'file')}](att:${id})`;
}

export async function save(id, name) {
  const url = await ensure(id), st = status.get(id);
  if (!url) return LABEL[st?.s]?.(st) || 'This file isn’t on this device';
  Object.assign(document.createElement('a'), { href: url, download: name || 'file' }).click();
  if (id.endsWith('.bin')) setTimeout(() => urls.get(id) === url && (URL.revokeObjectURL(url), urls.delete(id)), 60e3);
}

async function write(id, file) {
  const n = chunks(file.size);
  const m = { type: typeOf(id), size: file.size, name: alt(file.name) };
  await idb.putBlob({ id, n, done: false, at: Date.now(), m: await packMeta(id, m) });
  for (let i = 0; i < n; i += 16) {
    const rows = [];
    for (let j = i; j < Math.min(n, i + 16); j++)
      rows.push(await packChunk(id, j, new Uint8Array(await file.slice(j * CHUNK, (j + 1) * CHUNK).arrayBuffer())));
    await idb.putChunks(rows);
  }
  await idb.putBlob({ id, n, done: true, at: Date.now(), m: await packMeta(id, m) });
}

export async function begin(id, m) {
  if (!ID.test(id) || m.type !== typeOf(id) || !(m.size >= 0 && m.size <= MAX)) throw new Error('Bad attachment header.');
  const n = chunks(m.size);
  const r = await row(id);
  if (r?.done) return false;
  if (r && r.n !== n) await idb.deleteBlobs([id]);
  await idb.putBlob({ id, n, done: false, at: Date.now(), m: await packMeta(id, { type: m.type, size: m.size, name: alt(m.name) }) });
  return true;
}
export async function putChunks(id, list) {
  const rows = [];
  for (const [i, bytes] of list) rows.push(await packChunk(id, i, bytes));
  await idb.putChunks(rows);
}
export async function resumeAt(id) {
  const r = await row(id);
  if (!r || r.done) return 0;
  const keys = await idb.chunkKeysOf(id);
  let i = 0;
  while (i < keys.length && keys[i] === idb.chunkKey(id, i)) i++;
  return i;
}
export async function finish(id) {
  const r = await row(id);
  if (!r) return false;
  const keys = await idb.chunkKeysOf(id);
  if (keys.length !== r.n) return false;
  await idb.putBlob({ ...r, done: true, at: Date.now() });
  return true;
}


export async function reseal(on) {
  for (const r of await idb.allBlobs()) {
    try {
      const m = await openMeta(r);
      const keys = await idb.chunkKeysOf(r.id);
      for (let i = 0; i < keys.length; i += 32) {
        const rows = [];
        for (const key of keys.slice(i, i + 32)) {
          const k = parseInt(key.slice(key.lastIndexOf(':') + 1), 36);
          const c = await idb.getChunk(r.id, k);
          if (!!c.s === on) continue;
          rows.push(await packChunk(r.id, k, await openChunk(r.id, k, c, m.size), on));
        }
        if (rows.length) await idb.putChunks(rows);
      }
      await idb.putBlob({ ...r, m: await packMeta(r.id, m, on) });
    } catch (err) { throw new Error('Could not convert every attachment. Retry before sharing this device.', { cause: err }); }
  }
}

export async function usage() {
  const rows = await idb.allBlobs();
  let bytes = 0;
  for (const r of rows) {
    try { bytes += (await openMeta(r)).size; } catch { bytes += r.n * CHUNK; }
  }
  return { count: rows.length, bytes };
}

export async function prune(keep) {
  const doomed = (await idb.allBlobs()).map(r => r.id).filter(id => !keep.has(id) && !saving.has(id));
  if (doomed.length) await idb.deleteBlobs(doomed);
  doomed.forEach(id => { URL.revokeObjectURL(urls.get(id)); urls.delete(id); });
  return doomed.length;
}
