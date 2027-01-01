import * as idb from './idb.js';
import * as store from './store.js';
import * as history from './history.js';
import { pool, titled, sameName, fold, adopt } from './match.js';

const T = window.__TAURI__;
const KEY = 'mirror';
const MAX = 900000;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
let st = null, files = new Map(), ready = false, lead = !navigator.locks, started = false;
let blocked = new Set();
let busy = false, queued = 0, timer = 0, err = '', need = false, hook = () => {}, notice = () => {};

const hash = s => {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
  b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};
export const safe = s => {
  const t = s.replace(/[<>:"/\\|?*\u0000-\u001f#^[\]]/g, '-').slice(0, 100).replace(/^[.\s]+|[.\s]+$/g, '') || 'Untitled';
  return RESERVED.test(t) ? t + '_' : t;
};
const dirOf = n => n.folder ? n.folder.split('/').map(safe).join('/') + '/' : '';
const stem = p => p.slice(p.lastIndexOf('/') + 1).replace(/\.md$/i, '');
const parent = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
const blank = n => !n.body.replace(/^#[ \t]*/, '').trim();
export const norm = t => t.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
export const strip = (e, body) => e?.head ? body.replace(/^# [^\n]*\n?\n?/, '') : body;
export const out = (e, disk) => (e.bom ? '\uFEFF' : '') + (disk + '\n').replace(/\n/g, e.crlf ? '\r\n' : '\n');
const low = p => p.toLowerCase();
const fail = (e, word) => String(e?.message || e).includes(word);

export function want(n, e, taken) {
  const d = (n.deleted ? '.trash/' : '') + dirOf(n), s = d + safe(n.title), free = p => !taken.has(low(p));
  if (e && free(e.p) && low(e.p) === low(d + e.p.slice(e.p.lastIndexOf('/') + 1)) && e.t === n.title) return e.p;
  if (e && free(e.p) && (low(e.p) === low(s + '.md') || low(e.p).startsWith(low(s) + ' ') && /^\d+\.md$/i.test(e.p.slice(s.length + 1)))) return e.p;
  for (let i = 1; ; i++) { const p = i === 1 ? s + '.md' : `${s} ${i}.md`; if (free(p)) return p; }
}

const split = p => { const a = p.split('/'); return [a.slice(0, -1), a.at(-1)]; };
const dir = async (parts, create = false) => { let d = st.handle; for (const x of parts) d = await d.getDirectoryHandle(x, { create }); return d; };
const decode = async f => new TextDecoder('utf-8', { ignoreBOM: true }).decode(await f.arrayBuffer());
const io = T ? {
  scan: () => T.core.invoke('vault_scan'),
  read: path => T.core.invoke('vault_read', { path }),
  write: (path, text, expect) => T.core.invoke('vault_write', { path, text, expect }),
  move: (from, to) => T.core.invoke('vault_move', { from, to }),
  remove: path => T.core.invoke('vault_remove', { path }),
} : {
  async scan() {
    const res = [];
    const walk = async (d, pre, depth) => {
      for await (const [name, h] of d.entries()) {
        if (name.startsWith('.')) continue;
        if (h.kind === 'directory') { if (depth < 32) await walk(h, pre + name + '/', depth + 1); }
        else if (/\.md$/i.test(name)) { const f = await h.getFile(); res.push([pre + name, f.lastModified, f.size]); }
      }
    };
    await walk(st.handle, '', 0);
    return res;
  },
  async read(p) {
    const [ds, n] = split(p), f = await (await (await dir(ds)).getFileHandle(n)).getFile();
    if (f.size > 20e6) throw new Error('too large');
    return decode(f);
  },
  async write(p, text, expect) {
    const [ds, n] = split(p), d = await dir(ds, true);
    const cur = await d.getFileHandle(n).then(h => h.getFile(), () => null);
    if (!expect && cur) throw new Error('exists');
    if (expect && (!cur || cur.lastModified !== expect[0] || cur.size !== expect[1])) throw new Error('changed');
    const h = await d.getFileHandle(n, { create: true }), w = await h.createWritable();
    await w.write(text);
    await w.close();
    const f = await h.getFile();
    return [f.lastModified, f.size];
  },
  async move(a, b) {
    const text = await io.read(a);
    if (low(a) !== low(b)) { const [ds, n] = split(b); if (await dir(ds).then(d => d.getFileHandle(n), () => null)) throw new Error('exists'); }
    await io.remove(a);
    return io.write(b, text, null);
  },
  async remove(p) {
    const [ds, n] = split(p);
    await (await dir(ds)).removeEntry(n).catch(e => { if (e.name !== 'NotFoundError') throw e; });
    for (let i = ds.length; i > 0; i--) {
      const d = await dir(ds.slice(0, i));
      for await (const _ of d.keys()) return;
      await (await dir(ds.slice(0, i - 1))).removeEntry(ds[i - 1]);
    }
  },
};

const save = () => st && idb.setMeta(KEY, st).catch(e => console.error(e));
const entry = (p, f, raw, head) => ({ p, m: f.m, s: f.s, h: hash(norm(raw)), head, crlf: /\r\n/.test(raw), bom: raw.startsWith('\uFEFF'), u: 0 });

async function scan() {
  files = new Map((await io.scan()).map(([p, m, s]) => [low(p), { p, m, s }]));
  const claimed = new Set(), missing = [];
  let conflicts = 0, conflictId = null, added = 0;
  for (const [id, e] of Object.entries(st.map)) {
    if (!store.notes.has(id) && store.notes.size) { delete st.map[id]; continue; }
    const n = store.notes.get(id), f = files.get(low(e.p));
    if (f) claimed.add(low(e.p));
    if (!n || n.deleted || e.p.startsWith('.trash/')) continue;
    if (!f) { missing.push(id); continue; }
    if (!st.v && e.head && hash(strip(e, n.body)) === e.h && /^# /.test(strip(e, n.body)) && sameName(stem(e.p), store.titleOf(strip(e, n.body)))) {
      adopt(n, { body: strip(e, n.body) });
      Object.assign(e, { head: false, t: n.title, u: n.updated });
    }
    if (f.m === e.m && f.s === e.s) continue;
    const raw = await io.read(f.p).catch(() => null);
    if (raw === null) continue;
    const disk = norm(raw), h = hash(disk);
    Object.assign(e, { m: f.m, s: f.s, crlf: /\r\n/.test(raw), bom: raw.startsWith('\uFEFF') });
    if (h === e.h || disk.length > MAX) continue;
    store.emit('adopting', id);
    const head = e.head ? (/^# [^\n]*\n?\n?/.exec(n.body)?.[0] ?? `# ${stem(f.p)}\n\n`) : '', theirs = head + disk;
    if (hash(strip(e, n.body)) === e.h) { adopt(n, { body: theirs }); e.u = n.updated; }
    else if (await fold(n, theirs, f.p, b => hash(strip(e, b)) === e.h)) { conflicts++; conflictId = id; }
    e.h = h;
  }
  st.v = 1;
  const fresh = new Map();
  for (const f of files.values()) if (!claimed.has(low(f.p))) {
    const raw = await io.read(f.p).catch(() => null);
    if (raw !== null && norm(raw).length <= MAX) fresh.set(f, raw);
  }
  const byHash = new Map();
  for (const [f, raw] of fresh) { const h = hash(norm(raw)); if (!byHash.has(h)) byHash.set(h, f); }
  const lost = [];
  for (const id of missing) {
    const e = st.map[id], f = byHash.get(e.h), n = store.notes.get(id);
    if (!f || !fresh.has(f)) { lost.push(id); continue; }
    byHash.delete(e.h);
    fresh.delete(f);
    const name = stem(f.p), renamed = name !== stem(e.p), patch = { folder: store.folderOf(parent(f.p)) };
    Object.assign(e, { p: f.p, m: f.m, s: f.s });
    if (renamed && safe(n.title) !== name) {
      if (e.head || /^# /.test(n.body)) patch.body = n.body.replace(/^# [^\n]*/, `# ${name}`);
      else { e.head = true; patch.body = `# ${name}\n\n${n.body}`; }
    }
    adopt(n, patch);
    e.t = n.title;
    if (patch.body === undefined || e.head) e.u = n.updated;
  }
  if (lost.length > 5 && lost.length > Object.keys(st.map).length / 2)
    throw new Error(`${lost.length} files are missing from the folder, so nothing was changed. Delete those notes in Natino, or choose the folder again.`);
  lost.forEach(id => store.remove(id));
  const free = store.live().filter(n => !st.map[n.id] && !blank(n)), left = pool(free), byPath = new Map();
  for (const n of free) { const p = low(dirOf(n) + safe(n.title) + '.md'); if (!byPath.has(p)) byPath.set(p, n); }
  const todo = [...fresh].map(([f, raw]) => {
    const text = norm(raw), name = stem(f.p);
    return { f, raw, text, name, folder: store.folderOf(parent(f.p)), ...titled(name, text, true) };
  });
  // Sure matches first, for every file, so a looser one can't take the note another file is a copy of.
  for (const find of [
    t => left.file(t.name, t.text, t.body, t.folder),
    t => { const n = byPath.get(low(t.f.p)); return n && !st.map[n.id] ? n : null; },
    t => left.similar(t.body, t.folder),
    () => null,
  ]) for (const t of todo) {
    if (t.done) continue;
    let n = find(t);
    if (!n && find.length) continue;
    t.done = true;
    if (!n) { n = store.create({ body: t.body, folder: t.folder }); added++; }
    left.drop(n);
    // The note's own heading line stands in for a title the file only has in its name.
    const top = t.head && sameName(t.name, n.title) && /^# [^\n]*\n?\n?/.exec(n.body)?.[0], theirs = top ? top + t.text : t.body;
    if (n.body.trimEnd() === t.text.trimEnd()) t.head = false;
    else if (n.body.trimEnd() === `# ${t.name}\n\n${t.text}`.trimEnd()) { if (!t.head) adopt(n, { body: t.body }); }
    else if (await fold(n, theirs, t.f.p)) { conflicts++; conflictId = n.id; }
    const e = st.map[n.id] = { ...entry(t.f.p, t.f, t.raw, t.head), t: n.title };
    if (hash(strip(e, n.body)) === e.h) e.u = n.updated;
  }
  if (added) notice('added', added);
  if (lost.length) notice('trashed', lost.length);
  if (conflicts) notice('conflicts', conflicts, conflictId);
}

// Before the scan, which would read a file on its way out as a new note.
async function bury() {
  for (const p of st.graves.splice(0)) {
    if (Object.values(st.map).some(e => low(e.p) === low(p))) continue;
    await io.remove(p).catch(e => console.error(e));
    files.delete(low(p));
  }
}

async function push() {
  let stale = false;
  const taken = new Set([...files.keys(), ...blocked, ...Object.values(st.map).map(e => low(e.p))]);
  for (const n of store.notes.values()) {
    let e = st.map[n.id];
    if (blank(n) || e && e.u === n.updated || !e && n.deleted) continue;
    if (e) taken.delete(low(e.p));
    let p = want(n, e, taken), expect = e ? [e.m, e.s] : null;
    if (e && e.p !== p) {
      delete e.t;
      try {
        const moved = await io.move(e.p, p);
        files.delete(low(e.p));
        if (moved) [e.m, e.s] = moved;
        e.p = p;
        files.set(low(p), { p, m: e.m, s: e.s });
        expect = [e.m, e.s];
      } catch (x) {
        if (fail(x, 'exists')) { blocked.add(low(p)); taken.add(low(e.p)); stale = true; continue; }
        e.p = p;
        expect = null;
      }
    }
    taken.add(low(p));
    const disk = strip(e, n.body), h = hash(disk);
    if (!e || h !== e.h || !expect) {
      try {
        const [m, s] = await io.write(p, out(e || {}, disk), expect);
        e = st.map[n.id] = { head: false, crlf: false, bom: false, ...e, p, m, s, h };
        files.set(low(p), { p, m, s });
      } catch (x) {
        if (fail(x, 'exists')) blocked.add(low(p));
        if (fail(x, 'exists') || fail(x, 'changed')) { stale = true; continue; }
        throw x;
      }
    }
    e.u = n.updated;
  }
  return stale;
}

let paused = false;
export function pauseForSignOut(on) {
  if (on && busy) throw new Error('Wait for the folder to finish saving.');
  paused = on;
  if (!on) kick(0, true);
}

async function run(full) {
  if (paused) return;
  if (busy) return void (queued |= full ? 2 : 1);
  if (!st || !ready || !lead) return;
  if (!T && await st.handle.queryPermission({ mode: 'readwrite' }) !== 'granted') { need = true; return hook(); }
  if (paused) return;
  busy = true;
  need = false;
  try {
    await bury();
    if (full) await scan();
    if (await push()) queued |= 2;
    err = '';
  } catch (e) {
    err = String(e?.message || e);
    console.error(e);
  } finally {
    busy = false;
    save();
    hook();
    if (queued) { const q = queued; queued = 0; kick(q & 2 ? 300 : 800, !!(q & 2)); }
  }
}

let pending = false;
export function kick(ms = 800, full = false) {
  pending ||= full;
  clearTimeout(timer);
  timer = setTimeout(() => { const f = pending; pending = false; run(f); }, ms);
}

store.on((type, p) => {
  if (type === 'loaded') { ready = true; return kick(0, true); }
  if (type === 'cleared') return void (ready = false);
  if (!st || type === 'editing' || type === 'adopting') return;
  if (type === 'replaced' && st.map[p.from]) {
    if (st.map[p.to]) st.graves.push(st.map[p.to].p);
    st.map[p.to] = { ...st.map[p.from], u: 0 };
    delete st.map[p.from];
  }
  if (type === 'purged' && st.map[p.id]) { st.graves.push(st.map[p.id].p); delete st.map[p.id]; }
  kick();
});

export const supported = () => !!(T || window.showDirectoryPicker);
export const status = () => ({ on: !!st, name: st?.name || '', count: st ? Object.keys(st.map).length : 0, err, need, busy });
export const setHook = fn => (hook = fn);
export const setNotice = fn => (notice = fn);

export async function start() {
  ready = true;
  if (started) return kick(0, true);
  started = true;
  st = await idb.getMeta(KEY).catch(() => null) || null;
  if (st && T && !(await T.core.invoke('vault_root'))) err = 'The folder was moved or deleted. Choose it again.';
  navigator.locks?.request('natino-mirror', () => { lead = true; kick(0, true); return new Promise(() => {}); });
  setInterval(() => !document.hidden && kick(0, true), T ? 4000 : 10000);
  addEventListener('focus', () => kick(0, true));
  hook();
  kick(0, true);
}

export async function choose() {
  let next;
  if (T) {
    const root = await T.core.invoke('vault_pick');
    if (!root) return false;
    next = { name: root };
  } else {
    try {
      const handle = await showDirectoryPicker({ id: 'natino-md', mode: 'readwrite' });
      next = { name: handle.name, handle };
    } catch (e) {
      if (e.name === 'AbortError') return false;
      throw e;
    }
  }
  await history.snapshot('safety', 'Before connecting a Markdown folder').catch(e => console.error(e));
  st = { ...next, map: {}, graves: [], v: 1 };
  files = new Map();
  blocked = new Set();
  err = '';
  await save();
  hook();
  await run(true);
  return true;
}

export async function grant() {
  if (st?.handle && await st.handle.requestPermission({ mode: 'readwrite' }) === 'granted') kick(0, true);
}

export async function stop() {
  if (T) await T.core.invoke('vault_forget');
  st = null;
  err = '';
  need = false;
  await idb.setMeta(KEY, null);
  hook();
}

export const syncNow = () => kick(0, true);
