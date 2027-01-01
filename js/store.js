import * as idb from './idb.js';
import * as vault from './crypto.js';
import { index, unindex, clear as clearIndex } from './search.js';
import { forget } from './md.js';
import { has as inSpace, root as spaceRoot } from './spaces.js';

export const notes = new Map();
const listeners = new Set();
const dirty = new Set();
const gone = new Set();
const inflight = new Set();
const quiet = new Set();
const unpurged = new Set();
const JOURNAL = 'npplus.journal';
const GONE = 'npplus.journal-gone';
const JBIG = 500000;
let flushTimer = 0;
let jseq = 0;
let jqueued = false;

export const on = fn => (listeners.add(fn), () => listeners.delete(fn));
export const emit = (type, payload) => listeners.forEach(fn => fn(type, payload));

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const TAG_RE = /(?:^|[\s(])\/?#((?=[\p{L}\p{N}_/-]*\p{L})[\p{L}\p{N}][\p{L}\p{N}_/-]*)/gu;
const LINK_RE = /\[\[([^\][|\n]+?)\\?(?:\|[^\]\n]*)?\]\]/g;
const FENCE_RE = /```[\s\S]*?(?:```|$)|`[^`\n]*`/g;

let gen = 0;
const sig = n => n.title === undefined ? null : n.title + '\n' + n.links.join('\n');

export function derive(note) {
  const was = sig(note);
  const stripped = note.body.replace(FENCE_RE, ' ');
  const tags = [], links = [];
  let m;
  TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(stripped))) if (!tags.includes(m[1])) tags.push(m[1]);
  LINK_RE.lastIndex = 0;
  while ((m = LINK_RE.exec(stripped))) {
    const t = m[1].trim();
    if (t && !links.includes(t)) links.push(t);
  }
  note.tags = tags;
  note.links = links;
  note.title = titleOf(note.body);
  note.icon = iconOf(note.body);
  if (sig(note) !== was) gen++;
  return note;
}

export const ICON_RE = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*)\s*/u;
const MEDIA = String.raw`(?:!\[((?:[^\]\\]|\\.)*)\]\([^)\s]+(?:\s+"[^"]*")?\)|\[((?:[^\]\\]|\\.)*)\]\(att:[a-f0-9]{24}\.\w+\))`;
const MEDIA_LINE = new RegExp(`^(?:${MEDIA}\\s*)+$`), MEDIA_ONE = new RegExp(MEDIA, 'g');
const EXT = /\.(?:png|jpe?g|gif|webp|avif|heic|heif|svg|bmp|tiff?|mp4|webm|mov|m4v|pdf|txt|md|zip|bin)$/i;
const altOf = line => {
  for (const m of line.matchAll(MEDIA_ONE)) {
    const t = (m[1] ?? m[2]).replace(/\\(.)/g, '$1').replace(/\s*\|\s*\d+\s*$/, '').trim().replace(EXT, '').trim();
    if (t) return t;
  }
  return '';
};
const PROPS = /^---\n(?=[\w-]+:)(?:(?!---\n)[^\n]*\n){1,60}---(?:\n|$)/;
function head(body, media) {
  if (body.startsWith('---\n')) body = body.replace(PROPS, '');
  for (const line of body.split('\n', 12)) {
    if (line.startsWith('==⇅ ')) continue;
    const bare = line.replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)/, '');
    const icon = ICON_RE.exec(bare.trim())?.[0] || '', rest = bare.trim().slice(icon.length);
    if (MEDIA_LINE.test(rest)) {
      const t = altOf(rest);
      if (t || icon) return icon + t;
      continue;
    }
    const t = bare.replace(/[*_`]|^-{3,}$/g, '').trim();
    if (t) return media ? '' : t;
  }
  return '';
}
// A cut never leaves half an emoji behind.
export const cut = (s, n) => s.length <= n ? s : s.slice(0, /[\uD800-\uDBFF]/.test(s[n - 1]) ? n - 1 : n);
export const titleOf = body => cut(head(body).replace(ICON_RE, '').trim(), 120) || 'Untitled';
export const mediaTitle = body => cut(head(body, true).replace(ICON_RE, '').trim(), 120);
export const iconOf = body => ICON_RE.exec(head(body))?.[1] || '';

const num = (v, d) => (Number.isFinite(v) ? v : d);
const MAX_TIME = 8.64e15;
const made = v => Number.isFinite(v) && v >= 0 && v <= MAX_TIME ? v : Date.now();
const tick = n => Math.max(Date.now(), (n.updated || 0) + 1);
export const folderOf = f => typeof f === 'string'
  ? cut(f.split('/').map(x => x.replace(/[\u0000-\u001f\\]/g, '').trim()).filter(Boolean).join('/'), 200).replace(/[\s/]+$/, '') : '';
export const clean = r => r && typeof r === 'object' && typeof r.body === 'string' && typeof r.id === 'string' && /^[\w-]{1,64}$/.test(r.id)
  ? { id: r.id, body: r.body, pinned: r.pinned === true, color: typeof r.color === 'string' && /^#?[\w-]{1,24}$/.test(r.color) ? r.color : null,
      folder: folderOf(r.folder), created: made(r.created), updated: Math.min(Math.max(num(r.updated, 0), 0), MAX_TIME), rev: Math.max(1, num(r.rev, 1) | 0), deleted: r.deleted === true }
  : null;

export function create(patch = {}) {
  const now = Date.now();
  const note = derive({
    id: uid(), body: '', pinned: false, color: null,
    created: now, updated: now, rev: 1, deleted: false, ...patch, folder: folderOf(patch.folder ?? spaceRoot()),
  });
  notes.set(note.id, note);
  alive(note.id);
  index(note);
  touch(note.id);
  emit('created', note);
  return note;
}

export function update(id, patch, { silent = false, past = 0, keep = false } = {}) {
  const note = notes.get(id);
  if (!note) return null;
  const bodyChanged = patch.body !== undefined && patch.body !== note.body;
  const before = bodyChanged ? plain(note) : null;
  const updated = Math.max(keep ? (note.updated || 0) + 1 : tick(note), Math.min(past, MAX_TIME - 1) + 1);
  if ('deleted' in patch && !!patch.deleted !== !!note.deleted) gen++;
  Object.assign(note, patch);
  note.updated = updated;
  note.rev = (note.rev || 0) + 1;
  if (bodyChanged) { unindex(note.id); derive(note); index(note); }
  touch(id);
  if (before) emit('editing', before);
  if (!silent) emit('updated', note);
  return note;
}

export function remove(id) {
  const note = notes.get(id);
  if (!note) return;
  gen++;
  note.deleted = true;
  note.updated = tick(note);
  note.rev = (note.rev || 0) + 1;
  unindex(id);
  touch(id);
  emit('deleted', note);
}

export function restore(id) {
  const note = notes.get(id);
  if (!note) return;
  gen++;
  note.deleted = false;
  note.updated = tick(note);
  note.rev = (note.rev || 0) + 1;
  index(note);
  touch(id);
  emit('updated', note);
}

export function purge(id) {
  const updated = notes.get(id)?.updated;
  notes.delete(id);
  gen++;
  unindex(id);
  dirty.delete(id);
  quiet.delete(id);
  gone.add(id);
  unpurged.add(id);
  journal();
  schedule();
  emit('purged', { id, updated });
}

export function adopt(data, { tie = false } = {}) {
  const remote = clean(data);
  if (!remote) return false;
  const local = notes.get(remote.id);
  if (local && (local.updated > remote.updated || (local.updated === remote.updated && !tie))) return false;
  if (local && local.body !== remote.body) emit('editing', plain(local));
  derive(remote);
  notes.set(remote.id, remote);
  alive(remote.id);
  unindex(remote.id);
  if (!remote.deleted) index(remote);
  dirty.add(remote.id);
  quiet.add(remote.id);
  journal();
  schedule();
  emit(local ? 'updated' : 'created', remote);
  emit('adopted', remote);
  return true;
}

export const isDirty = id => (dirty.has(id) || inflight.has(id)) && !quiet.has(id);

const alive = id => { gone.delete(id); unpurged.delete(id); };

function touch(id) { quiet.delete(id); dirty.add(id); journal(); schedule(); }

function journal() {
  if (jqueued) return;
  jqueued = true;
  queueMicrotask(() => {
    jqueued = false;
    const rows = [...new Set([...inflight, ...dirty])].map(id => notes.get(id)).filter(Boolean).map(plain);
    const set = v => v.length ? localStorage.setItem(JOURNAL, JSON.stringify(v)) : localStorage.removeItem(JOURNAL);
    const put = v => {
      try { set(v); }
      catch { try { set(v.filter(r => r.body.length < JBIG)); } catch { try { localStorage.removeItem(JOURNAL); } catch {} } }
    };
    try { unpurged.size ? localStorage.setItem(GONE, JSON.stringify([...unpurged])) : localStorage.removeItem(GONE); } catch {}
    const seq = ++jseq;
    if (!vault.isEnabled()) return put(rows);
    if (vault.isUnlocked()) seal(rows).then(v => seq === jseq && put(v), () => {});
  });
}

function readJournal(key = JOURNAL) {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

function schedule() {
  if (flushTimer) return;
  flushTimer = setTimeout(flush, 400);
}

async function seal(rows) {
  if (!vault.isEnabled()) return rows;
  const out = [];
  for (const row of rows) out.push(await vault.encryptNote(row));
  if (out.some(vault.noteHoldsPlaintext))
    throw new Error('Refusing to write a plaintext note into an encrypted vault.');
  return out;
}

let flushing = Promise.resolve();
export function flush() {
  clearTimeout(flushTimer);
  flushTimer = 0;
  const run = flushing.then(flushNow);
  flushing = run.catch(() => {});
  return run;
}

async function flushNow() {
  if (!dirty.size && !gone.size) return;
  if (!(await vault.canPersist())) return false;
  const batch = [...dirty].map(id => notes.get(id)).filter(Boolean);
  const echo = new Set(batch.filter(n => quiet.has(n.id)).map(n => n.id));
  const removed = [...gone];
  batch.forEach(n => inflight.add(n.id));
  dirty.clear();
  gone.clear();
  try {
    if (batch.length) await idb.putNotes(await seal(batch.map(plain)));
    if (removed.length) await idb.deleteNotes(removed);
  } catch (err) {
    batch.forEach(n => { inflight.delete(n.id); if (notes.has(n.id)) dirty.add(n.id); });
    removed.forEach(id => notes.has(id) || gone.add(id));
    journal();
    emit('save-failed', err);
    return false;
  }
  batch.forEach(n => inflight.delete(n.id));
  removed.forEach(id => gone.has(id) || unpurged.delete(id));
  echo.forEach(id => dirty.has(id) || quiet.delete(id));
  journal();
  emit('flushed', { batch: batch.filter(n => !echo.has(n.id)), removed });
}

export async function rewriteAll() {
  for (const id of notes.keys()) dirty.add(id);
  return await flush() !== false;
}

export function clear() {
  clearIndex();
  forget();
  notes.clear();
  gen++;
  dirty.clear();
  quiet.clear();
  gone.clear();
  clearTimeout(flushTimer);
  flushTimer = 0;
  emit('cleared');
}

export const plain = n => ({
  id: n.id, body: n.body, pinned: !!n.pinned, color: n.color || null,
  created: n.created, updated: n.updated, rev: n.rev || 1, deleted: !!n.deleted, ...n.folder ? { folder: n.folder } : {},
});

export function folders() {
  const counts = new Map();
  for (const n of notes.values()) {
    if (n.deleted || !n.folder || isTemplate(n)) continue;
    const parts = n.folder.split('/');
    parts.forEach((_, i) => { const f = parts.slice(0, i + 1).join('/'); counts.set(f, (counts.get(f) || 0) + 1); });
  }
  return counts;
}

const SEALED_ROW = /^np[23]:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]{22,}={0,2}$/;

let early = null;
export const prefetch = () => { early = { at: Date.now(), rows: idb.allNotes() }; early.rows.catch(() => {}); };

export async function load() {
  const pre = early && Date.now() - early.at < 1000 ? early.rows : null;
  early = null;
  const rows = await (pre ? pre.catch(() => idb.allNotes()) : idb.allNotes());
  for (const id of readJournal(GONE)) if (typeof id === 'string') { gone.add(id); unpurged.add(id); }
  let sealed = 0;
  const all = rows.map(clean).filter(row => row && !unpurged.has(row.id));
  const opened = new Map();
  const locked = all.filter(row => vault.isEnabled() && vault.noteLooksEncrypted(row) && vault.isUnlocked());
  for (let i = 0; i < locked.length; i += 64)
    await Promise.all(locked.slice(i, i + 64).map(row => vault.decryptNote(row, { legacy: true }).then(r => opened.set(row, clean(r)), () => opened.set(row, null))));
  for (const row of all) {
    let rec = row;
    if (!vault.isEnabled() && SEALED_ROW.test(row.body)) { sealed++; continue; }
    if (vault.isEnabled() && vault.noteLooksEncrypted(row)) {
      if (!vault.isUnlocked()) { sealed++; continue; }
      rec = opened.get(row);
      if (!rec) { sealed++; continue; }
      if (vault.isLegacy(row)) dirty.add(rec.id);
    } else if (vault.isEnabled()) dirty.add(rec.id);
    const note = derive(rec);
    notes.set(note.id, note);
    if (!note.deleted) index(note);
  }
  const recovered = [];
  for (const row of readJournal().map(clean).filter(Boolean)) {
    if (unpurged.has(row.id)) continue;
    let rec = row;
    if (vault.noteLooksEncrypted(row)) {
      if (!vault.isUnlocked()) continue;
      try { rec = clean(await vault.decryptNote(row)); } catch { continue; }
      if (!rec) continue;
    }
    const cur = notes.get(rec.id);
    if (cur && cur.updated >= rec.updated) continue;
    recovered.push({ id: rec.id, before: cur ? plain(cur) : null });
    if (cur) unindex(cur.id);
    const note = derive(rec);
    notes.set(note.id, note);
    if (!note.deleted) index(note);
    dirty.add(note.id);
  }
  if (dirty.size || gone.size) schedule();
  emit('loaded', notes.size);
  return { loaded: notes.size, sealed, recovered };
}

export const live = () => [...notes.values()].filter(n => !n.deleted);
export const isTemplate = n => n.folder === 'Templates' || n.folder.startsWith('Templates/');
export const isDaily = n => /^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}(?:, \d{4})?$/.test(n.title);
export const LABELS = { red: '#e5484d', orange: '#f76b15', yellow: '#e2b203', green: '#30a46c', blue: '#0090ff', purple: '#8e4ec6', gray: '#8b8d98' };
export const meta = n => { const p = (n?.color || '').split('-'); return { label: Object.hasOwn(LABELS, p[0]) ? p[0] : null, archived: p.includes('archived'), locked: p.includes('locked'), todo: p.includes('todo') }; };
export function setMeta(id, patch, opts) {
  const n = notes.get(id);
  if (!n) return;
  const m = { ...meta(n), ...patch };
  const color = [m.label, m.archived && !m.todo && 'archived', m.locked && 'locked', m.todo && 'todo'].filter(Boolean).join('-') || null;
  if (color !== (n.color || null)) update(id, { color }, { keep: true, ...opts });
}
export const trashed = () => [...notes.values()].filter(n => n.deleted);

export const hue = tag => [...tag].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
export function tagCounts() {
  const counts = new Map();
  for (const n of notes.values()) {
    if (n.deleted || !inSpace(n)) continue;
    for (const t of n.tags) counts.set(t, (counts.get(t) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const loose = t => t.toLowerCase().replace(/-/g, '');
let maps = { gen: -1 };
function lookups() {
  if (maps.gen === gen) return maps;
  const exact = new Map(), near = new Map(), back = new Map();
  for (const n of notes.values()) {
    if (n.deleted) continue;
    const t = n.title.toLowerCase(), l = loose(n.title);
    if (!exact.has(t)) exact.set(t, n);
    if (!near.has(l)) near.set(l, n);
    for (const k of new Set(n.links.map(loose))) back.has(k) ? back.get(k).push(n) : back.set(k, [n]);
  }
  return (maps = { gen, exact, near, back });
}
export function byTitle(title) {
  const key = title.trim().toLowerCase(), m = lookups();
  return m.exact.get(key) || m.near.get(loose(key)) || null;
}

export function relink(from, to) {
  const k = loose(from.trim()), hits = lookups().back.get(k) || [], re = new RegExp(`${FENCE_RE.source}|${LINK_RE.source}`, 'g');
  if (!k || !to.trim() || /[[\]|\n]/.test(to)) return [];
  return hits.filter(n => {
    if (meta(n).locked) return false;
    const body = n.body.replace(re, (m, t) => t === undefined || loose(t.trim()) !== k ? m : m.replace(t, () => to));
    return body !== n.body && update(n.id, { body });
  }).map(n => n.id);
}

export const TAG_OK = /^(?=[\p{L}\p{N}_/-]*\p{L})[\p{L}\p{N}][\p{L}\p{N}_/-]*$/u;
const under = (t, from) => t === from || t.startsWith(from + '/');
export function retag(from, to) {
  if (!TAG_OK.test(from) || !TAG_OK.test(to) || from === to) return [];
  const re = new RegExp(String.raw`${FENCE_RE.source}|\[\[[^\]\n]*\]\]|\[[^\]\n]*\]\([^)\n]*\)|${TAG_RE.source}`, 'gu'), out = [];
  for (const n of notes.values()) {
    if (n.deleted || meta(n).locked || !n.tags.some(t => under(t, from))) continue;
    const body = n.body.replace(re, (m, t) => t === undefined || !under(t, from) ? m : m.slice(0, m.length - t.length) + to + t.slice(from.length));
    if (body !== n.body) { out.push({ id: n.id, was: n.body, body }); update(n.id, { body }); }
  }
  return out;
}

// The tag goes from lines that hold only tags; inside a sentence just its # does, so the words stay. Code and links are left alone.
const TAG_LINE = /^[ \t]*(?:#[\p{L}\p{N}_/-]+[ \t]*)+$/u;
export function untag(id, tag) {
  const n = notes.get(id);
  if (!n || n.deleted || meta(n).locked || !n.tags.includes(tag)) return null;
  const re = new RegExp(String.raw`${FENCE_RE.source}|\[\[[^\]\n]*\]\]|\[[^\]\n]*\]\([^)\n]*\)|${TAG_RE.source}`, 'gu');
  const hits = [...n.body.matchAll(re)].filter(m => m[1] === tag).map(m => m.index + m[0].length - tag.length - 1);
  let body = n.body;
  for (const i of hits.reverse()) {
    const from = body.lastIndexOf('\n', i - 1) + 1, nl = body.indexOf('\n', i), to = nl < 0 ? body.length : nl, end = i + 1 + tag.length;
    if (!TAG_LINE.test(body.slice(from, to))) { body = body.slice(0, body[i - 1] === '/' ? i - 1 : i) + body.slice(i + 1); continue; }
    const rest = (body.slice(from, i) + body.slice(end, to)).replace(/[ \t]+/g, ' ').trim(), before = body.slice(0, from), after = body.slice(to);
    body = rest ? before + rest + after : after.trim() ? before + after.replace(/^\n{1,2}/, '') : before.replace(/\n+$/, '');
  }
  if (body === n.body) return null;
  const was = n.body;
  update(id, { body });
  return { id, was, body };
}

export function backlinks(id) {
  const note = notes.get(id);
  if (!note) return [];
  return (lookups().back.get(loose(note.title)) || []).filter(n => n.id !== id);
}

