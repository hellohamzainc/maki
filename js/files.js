import { native } from './log.js';
import * as idb from './idb.js';
import * as store from './store.js';


const T = window.__TAURI__;
const KEY = 'files';
export const EXT = /\.(md|markdown|mdown|txt)$/i;
export const MAX = 900000;

let links = {};
const persist = () => idb.setMeta(KEY, links).catch(e => console.error(e));

export async function load() {
  links = await idb.getMeta(KEY).catch(() => null) || {};
}
store.on((type, p) => {
  if (type === 'replaced' && links[p.from] && !links[p.to]) { links[p.to] = links[p.from]; delete links[p.from]; persist(); }
  if (type === 'purged' && links[p.id]) unlink(p.id);
});

export const of = id => links[id] || null;
export const pending = id => !!links[id] && (store.notes.get(id)?.updated || 0) > links[id].at;

export async function linked(f) {
  for (const [id, l] of Object.entries(links)) {
    if (!store.notes.get(id) || store.notes.get(id).deleted) continue;
    if (f.path ? l.path === f.path : f.handle && l.handle && await f.handle.isSameEntry(l.handle).catch(() => false)) return id;
  }
  return null;
}

export const canPick = () => !!(T || window.showOpenFilePicker);

export async function pick() {
  if (T) return native('pick_files');
  try {
    const hs = await showOpenFilePicker({ multiple: true, types: [{ description: 'Text and Markdown', accept: { 'text/plain': ['.txt', '.md', '.markdown', '.mdown'] } }] });
    return fromHandles(hs);
  } catch (e) {
    if (e.name === 'AbortError') return [];
    throw e;
  }
}

export async function fromHandles(hs) {
  const out = [];
  for (const handle of hs) {
    if (handle?.kind !== 'file' || !EXT.test(handle.name)) continue;
    const f = await handle.getFile();
    if (f.size <= 20e6) out.push({ name: f.name, text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(await f.arrayBuffer()), handle, stamp: [f.lastModified, f.size] });
  }
  return out;
}

export function link(id, { name, path, handle, text, stamp }, head) {
  links[id] = { name, path, handle, stamp, head: !!head, crlf: /\r\n/.test(text), bom: text.startsWith('\uFEFF'), eol: /\n$/.test(text), at: Date.now() };
  // A file that joined a note you already had may differ from it: that counts as not saved yet.
  const flat = s => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimEnd();
  if (flat(outText(id)) !== flat(text)) links[id].at = 0;
  persist();
}

export function unlink(id) {
  const path = links[id]?.path;
  if (T && path && !Object.entries(links).some(([k, l]) => k !== id && l.path === path))
    native('forget_file', { path }).catch(() => {});
  delete links[id];
  persist();
}

export function outText(id) {
  const lk = links[id];
  let text = store.notes.get(id).body;
  if (lk.head) text = text.replace(/^# [^\n]*\n\n?/, '');
  if (lk.eol && text && !text.endsWith('\n')) text += '\n';
  if (lk.crlf) text = text.replace(/\r?\n/g, '\r\n');
  return (lk.bom ? '\uFEFF' : '') + text;
}

export async function save(id, force) {
  const lk = links[id];
  const text = outText(id);
  const expect = force ? null : lk.stamp || null;
  if (lk.path) lk.stamp = await native('save_file', { path: lk.path, text, expect });
  else {
    if ((await lk.handle.queryPermission({ mode: 'readwrite' })) !== 'granted'
      && (await lk.handle.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('Permission to write the file was not given.');
    const now = await lk.handle.getFile();
    if (expect && (now.lastModified !== expect[0] || now.size !== expect[1])) throw new Error('changed');
    const w = await lk.handle.createWritable();
    await w.write(text);
    await w.close();
    const f = await lk.handle.getFile();
    lk.stamp = [f.lastModified, f.size];
  }
  lk.at = Date.now();
  persist();
}
