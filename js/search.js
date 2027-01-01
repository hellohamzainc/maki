import { hasConflict } from './merge.js';
import { has as inSpace, root, rel } from './spaces.js';
const postings = new Map();
const docs = new Map();
let sorted = null, spliced = 0;

const TOKEN_RE = /[\p{L}\p{N}][\p{L}\p{N}_'-]*/gu;

const ASCII = /^[\x00-\x7f]*$/;
export const fold = s => ASCII.test(s) ? s.toLowerCase() : s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
export const tokenize = text => {
  const out = [];
  let m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(text))) out.push(fold(m[0]));
  return out;
};

const waiting = new Map();
const ric = globalThis.requestIdleCallback || (f => setTimeout(() => f({ timeRemaining: () => 8 }), 30));
let idling = false;

export function index(note) {
  waiting.set(note.id, note);
  if (idling) return;
  idling = true;
  ric(function step(dl) {
    let n = 0;
    for (const [id, x] of waiting) {
      waiting.delete(id);
      put(x);
      if (++n % 50 === 0 && dl.timeRemaining() < 2) break;
    }
    if (waiting.size) ric(step); else idling = false;
  });
}

export function drain() {
  for (const x of waiting.values()) put(x);
  waiting.clear();
}

function put(note) {
  if (docs.has(note.id)) unindex(note.id);
  const seen = new Set(tokenize(note.title + '\n' + note.body).flatMap(t => /[_'-]/.test(t) ? [t, ...t.split(/[_'-]+/).filter(Boolean)] : t));
  for (const t of note.tags) seen.add(fold(t));
  docs.set(note.id, seen);
  for (const t of seen) {
    let set = postings.get(t);
    if (!set) { postings.set(t, (set = new Set())); if (sorted && ++spliced > 500) sorted = null; else if (sorted) sorted.splice(lowerBound(sorted, t), 0, t); }
    set.add(note.id);
  }
}

export function unindex(id) {
  waiting.delete(id);
  const seen = docs.get(id);
  if (!seen) return;
  for (const t of seen) {
    const set = postings.get(t);
    if (!set) continue;
    set.delete(id);
    if (!set.size) {
      postings.delete(t);
      if (sorted) { const i = lowerBound(sorted, t); if (sorted[i] === t) sorted.splice(i, 1); }
    }
  }
  docs.delete(id);
}

// Every word (tags too) a note is indexed under.
export const wordsOf = id => (drain(), docs.get(id) || new Set());

export const having = words => {
  drain();
  const sets = [...new Set(words)].map(w => postings.get(w) || new Set()).sort((a, b) => a.size - b.size);
  return sets.length ? [...sets[0]].filter(id => sets.every(s => s.has(id))) : [];
};

export const clear = () => { postings.clear(); docs.clear(); waiting.clear(); sorted = null; };

function tokenList() {
  drain();
  if (!sorted) { sorted = [...postings.keys()].sort(); spliced = 0; }
  return sorted;
}

function lowerBound(arr, target) {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < target) lo = mid + 1; else hi = mid;
  }
  return lo;
}

function prefixIds(prefix, limit = 400) {
  const arr = tokenList();
  const ids = new Set();
  const start = lowerBound(arr, prefix);
  for (let i = start; i < arr.length && i - start < limit; i++) {
    if (!arr[i].startsWith(prefix)) break;
    for (const id of postings.get(arr[i])) ids.add(id);
    if (ids.size > 5000) break;
  }
  return ids;
}

function matchIds(term) {
  const ids = prefixIds(term);
  if (term.length > 2 && ids.size < 5000) for (const k of tokenList()) if (k.includes(term, 1)) for (const id of postings.get(k)) ids.add(id);
  if (!ids.size && term.length >= 4) {
    const max = term.length >= 7 ? 2 : 1;
    for (const k of tokenList()) if (typos(term, k, max) <= max) for (const id of postings.get(k)) ids.add(id);
  }
  return ids;
}

function startIds(prefix) {
  const arr = tokenList(), ids = new Set();
  for (let i = lowerBound(arr, prefix); i < arr.length && arr[i].startsWith(prefix); i++) for (const id of postings.get(arr[i])) ids.add(id);
  return ids;
}

const HAS = {
  task: n => /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\]/m.test(n.body),
  link: n => n.links?.length > 0,
  tag: n => n.tags?.length > 0,
  image: n => /!\[[^\]\n]*\]\([^)\s]+/.test(n.body),
  file: n => /(?:^|[^!])\[[^\]\n]*\]\(att:[a-f0-9]{24}\.\w+\)/m.test(n.body),
  url: n => /\bhttps?:\/\/\S|(?:^|\s)www\.\S/i.test(n.body),
  code: n => /```|`[^`\n]+`/.test(n.body),
  reminder: n => /@(?:remind|every)\b/i.test(n.body),
};
// in:work is the folder Work and everything under it. With no such folder it is the ones whose path starts that way, then any subfolder that does.
function dirTest(f, notes) {
  let starts = false;
  for (const n of notes.values()) {
    if (n.deleted || !inSpace(n)) continue;
    const x = (n.folder || '').toLowerCase();
    if (x === f || x.startsWith(f + '/')) return n => ((n.folder || '') + '/').toLowerCase().startsWith(f + '/');
    starts ||= x.startsWith(f);
  }
  return n => { const x = (n.folder || '').toLowerCase(); return starts ? x.startsWith(f) : x.includes('/' + f); };
}

const DATE = /^(edited|updated|modified|created):(<=|>=|<|>)?(.+)$/i;
function span(v) {
  const now = new Date(), day = (y, m, d) => +new Date(y, m, d);
  let m;
  if (v === 'today') return [day(now.getFullYear(), now.getMonth(), now.getDate()), day(now.getFullYear(), now.getMonth(), now.getDate() + 1)];
  if (v === 'yesterday') return [day(now.getFullYear(), now.getMonth(), now.getDate() - 1), day(now.getFullYear(), now.getMonth(), now.getDate())];
  if ((m = /^(\d{1,4})([dwmy])$/.exec(v))) {
    const k = +m[1], t = new Date(now);
    if (m[2] === 'd') t.setDate(t.getDate() - k); else if (m[2] === 'w') t.setDate(t.getDate() - 7 * k); else if (m[2] === 'm') t.setMonth(t.getMonth() - k); else t.setFullYear(t.getFullYear() - k);
    return [+t, +t, true];
  }
  if (!(m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(v))) return null;
  const y = +m[1], mo = m[2] ? m[2] - 1 : 0, d = m[3] ? +m[3] : 1, at = new Date(y, mo, d);
  if (mo > 11 || at.getMonth() !== mo || at.getDate() !== d) return null;
  return [+at, m[3] ? day(y, mo, d + 1) : m[2] ? day(y, mo + 1, 1) : day(y + 1, 0, 1)];
}
function when(op, v) {
  const s = span(v);
  if (!s) return null;
  const [a, b, rel] = s;
  if (rel) return op?.[0] === '<' ? [-Infinity, a] : [a, Infinity];
  return op === '>' ? [b, Infinity] : op === '>=' ? [a, Infinity] : op === '<' ? [-Infinity, a] : op === '<=' ? [-Infinity, b] : [a, b];
}

export const lineWords = raw => { const q = parseQuery(raw); return [...q.phrases, ...q.terms.filter(t => !/^[a-z]+:/.test(t))]; };

const tokens = raw => raw.trim().match(/-?[a-z]+:"[^"]*"?|-?"[^"]*"?|\S+/gi) || [];

export function parseQuery(raw) {
  const filters = { tags: [], pinned: false, terms: [], folder: null, phrases: [], not: [], notPhrases: [], notTags: [], notFolders: [], has: [], notHas: [], titles: [], notTitles: [], dates: [] };
  for (const tok of tokens(raw)) {
    const neg = tok.length > 1 && tok[0] === '-' && tok[1] !== '-', bare = neg ? tok.slice(1) : tok;
    if (bare[0] === '"') {
      const p = fold(bare.replace(/^"|"$/g, '')).replace(/\s+/g, ' ').trim();
      if (p) (neg ? filters.notPhrases : filters.phrases).push(p);
      continue;
    }
    const part = bare.replace(/^([a-z]+:)"([^"]*)"?$/i, '$1$2');
    if (!part) continue;
    const lp = fold(part), dm = DATE.exec(lp), hm = /^has:([a-z]+?)s?$/.exec(lp);
    if (/^(edited|updated|modified|created|has|title):[<>=]*$/.test(lp)) continue;
    if (dm) { const r = when(dm[2], dm[3]); if (r) filters.dates.push({ key: dm[1] === 'created' ? 'created' : 'updated', lo: r[0], hi: r[1] }); }
    else if (hm) { if (HAS[hm[1]]) (neg ? filters.notHas : filters.has).push(hm[1]); }
    else if (/^title:./.test(lp)) (neg ? filters.notTitles : filters.titles).push(lp.slice(6));
    else if (neg && lp === 'is:pinned') filters.unpinned = true;
    else if (neg && /^(folder|in):./.test(lp)) filters.notFolders.push(part.slice(part.indexOf(':') + 1).toLowerCase().replace(/^\/+|\/+$/g, ''));
    else if (neg && lp.startsWith('tag:') && lp.length > 4) filters.notTags.push(lp.slice(4));
    else if (neg && part.startsWith('#') && part.length > 1) filters.notTags.push(fold(part.slice(1)));
    else if (neg) { if (!/^[a-z]+:/.test(lp)) filters.not.push(lp); }
    else if (lp === 'is:pinned') filters.pinned = true;
    else if (lp === 'is:unfiled') filters.unfiled = true;
    else if (lp === 'is:conflict') filters.conflict = true;
    else if (lp === 'is:archived') filters.archived = true;
    else if (lp === 'is:locked') filters.locked = true;
    else if (lp === 'is:template') filters.template = true;
    else if (lp === 'is:todo') filters.todo = true;
    else if (lp === 'tag:' || lp === 'in:' || lp === 'folder:') continue;
    else if (/^(color|label):[a-z]+$/i.test(part)) filters.label = part.slice(part.indexOf(':') + 1).toLowerCase();
    else if (/^(folder|in):./i.test(part)) filters.folder = part.slice(part.indexOf(':') + 1).toLowerCase().replace(/^\/+|\/+$/g, '');
    else if (lp.startsWith('tag:')) filters.tags.push(lp.slice(4));
    else if (part.startsWith('#') && part.length > 1) filters.tags.push(fold(part.slice(1)));
    else filters.terms.push(fold(part));
  }
  return filters;
}

export function search(raw, notes, { limit = 200 } = {}) {
  drain();
  const q = parseQuery(raw);
  const terms = q.terms.flatMap(tokenize);
  let candidates = null;

  const sets = [...terms, ...q.phrases.flatMap(tokenize)].map(matchIds);
  sets.sort((a, b) => a.size - b.size);
  for (const set of sets) {
    if (!candidates) { candidates = new Set(set); continue; }
    for (const id of candidates) if (!set.has(id)) candidates.delete(id);
    if (!candidates.size) break;
  }

  let pool = candidates
    ? [...candidates].map(id => notes.get(id)).filter(n => n && !n.deleted)
    : [...notes.values()].filter(n => !n.deleted);

  if (!q.conflict) pool = pool.filter(inSpace);
  if (q.pinned) pool = pool.filter(n => n.pinned);
  if (q.conflict) pool = pool.filter(n => hasConflict(n.body));
  const flag = (n, f) => (n.color || '').split('-').includes(f);
  if (!q.conflict) pool = pool.filter(n => flag(n, 'archived') === !!q.archived);
  const tpl = n => n.folder === 'Templates' || (n.folder || '').startsWith('Templates/');
  if (!q.conflict) pool = pool.filter(n => tpl(n) === !!(q.template || (q.folder !== null && q.folder.startsWith('templates'))));
  if (q.locked) pool = pool.filter(n => flag(n, 'locked'));
  pool = pool.filter(n => flag(n, 'todo') === !!q.todo);
  if (q.label) pool = pool.filter(n => (n.color || '').split('-')[0] === q.label);
  if (q.folder !== null) pool = pool.filter(dirTest(q.folder, notes));
  if (q.unfiled) pool = pool.filter(n => (n.folder || '') === root());
  if (q.tags.length)
    pool = pool.filter(n => {
      const lower = n.tags.map(fold);
      return q.tags.every(t => lower.some(x => x === t || x.startsWith(t + '/')));
    });
  if (q.unpinned) pool = pool.filter(n => !n.pinned);
  for (const f of q.notFolders) { const inside = dirTest(f, notes); pool = pool.filter(n => !inside(n)); }
  if (q.notTags.length) pool = pool.filter(n => !n.tags.some(x => (x = fold(x), q.notTags.some(t => x === t || x.startsWith(t + '/')))));
  if (q.has.length || q.notHas.length) pool = pool.filter(n => q.has.every(h => HAS[h](n)) && !q.notHas.some(h => HAS[h](n)));
  if (q.titles.length || q.notTitles.length) pool = pool.filter(n => { const t = fold(n.title); return q.titles.every(x => t.includes(x)) && !q.notTitles.some(x => t.includes(x)); });
  for (const { key, lo, hi } of q.dates) pool = pool.filter(n => { const t = key === 'created' ? n.created || n.updated : n.updated; return t >= lo && t < hi; });
  if (q.not.length) {
    const out = new Set();
    for (const w of q.not) {
      let ids = null;
      for (const t of tokenize(w)) { const s = startIds(t); ids = ids ? new Set([...ids].filter(id => s.has(id))) : s; }
      if (ids) for (const id of ids) out.add(id);
    }
    pool = pool.filter(n => !out.has(n.id));
  }
  if (q.phrases.length || q.notPhrases.length)
    pool = pool.filter(n => {
      const t = fold(n.title + '\n' + n.body).replace(/\s+/g, ' ');
      return q.phrases.every(p => t.includes(p)) && !q.notPhrases.some(p => t.includes(p));
    });

  const now = Date.now();
  const scored = pool.map(n => {
    let score = 0;
    const title = fold(n.title);
    for (const t of terms) {
      const at = title.indexOf(t);
      if (at === 0) score += 60; else if (at > 0) score += 30;
      if (n.tags.some(x => fold(x).startsWith(t))) score += 20;
    }
    for (const p of q.phrases) if (title.includes(p)) score += 40;
    if (n.pinned) score += 45;
    score += Math.max(0, 25 - (now - n.updated) / 86400000);
    return { note: n, score };
  });

  scored.sort((a, b) => b.score - a.score || b.note.updated - a.note.updated);
  return scored.slice(0, limit).map(s => s.note);
}

const plainTerm = tok => parseQuery(tok).terms.length > 0;

// For a search with several words that no note has all of: the notes that come closest, rarer words counting for more, each with the words it lacks.
export function nearly(raw, notes, { limit = 20 } = {}) {
  const all = tokens(raw), keep = all.filter(t => !plainTerm(t)).join(' '), words = [...new Set(all.filter(plainTerm).flatMap(tokenize))].slice(0, 8);
  if (words.length < 2) return [];
  const found = new Map();
  let most = 0;
  for (const w of words) {
    const hits = search(`${keep} ${w}`, notes, { limit: 1e6 }), weight = Math.log(1 + notes.size / (hits.length || 1));
    // A word most notes have says nothing about which one was meant.
    if (hits.length > Math.max(8, notes.size * .4)) continue;
    for (const n of hits) {
      const f = found.get(n) || { note: n, score: 0, has: new Set() };
      f.score += weight * (fold(n.title).includes(w) ? 1.6 : 1);
      f.has.add(w);
      found.set(n, f);
      most = Math.max(most, f.score);
    }
  }
  return [...found.values()].filter(f => f.score >= most * .5).sort((a, b) => b.score - a.score || b.note.updated - a.note.updated).slice(0, limit)
    .map(f => ({ note: f.note, miss: words.filter(w => !f.has.has(w)) }));
}

const quoted = v => /\s/.test(v) ? `"${v}"` : v;
export const folderToken = f => 'in:' + quoted(f);
const DATES = [['today', 'Today'], ['7d', 'Past 7 days'], ['30d', 'Past 30 days'], ['1y', 'Past year']];
const HAS_NAMES = { task: 'With to-dos', image: 'With images', file: 'With files', link: 'With note links', url: 'With web links', code: 'With code', reminder: 'With reminders', tag: 'Tagged' };
const IS_NAMES = { pinned: 'Pinned', unfiled: 'No folder', archived: 'Archived', locked: 'Locked', conflict: 'Needs a version picked', template: 'Templates' };

// What would cut these results down, as {kind, token, label, n}: folders at the first level that splits them, no folder, the commonest tags, how recent, to-dos.
export function facets(list, raw) {
  const q = parseQuery(raw), total = list.length, base = root(), dirs = new Map(), tags = new Map(), out = [];
  if (total < 2) return out;
  let loose = 0;
  const add = (kind, token, label, n) => n && n < total && !label.includes('"') && out.push({ kind, token, label, n });
  for (const n of list) {
    const f = n.folder || '';
    if (f === base) loose++;
    else (base ? f.slice(base.length + 1) : f).split('/').forEach((_, i, a) => { const k = a.slice(0, i + 1).join('/'); dirs.set(k, (dirs.get(k) || 0) + 1); });
    // #work finds #work/plans too, so it counts there as well.
    for (const t of new Set(n.tags.flatMap(t => fold(t).split('/').map((_, i, a) => a.slice(0, i + 1).join('/'))))) tags.set(t, (tags.get(t) || 0) + 1);
  }
  const some = [...dirs].filter(([, c]) => c < total), top = Math.min(...some.map(([f]) => f.split('/').length));
  for (const [f, c] of some.filter(([f]) => f.split('/').length === top).sort((a, b) => b[1] - a[1]).slice(0, 4)) add('folder', folderToken((base ? base + '/' : '') + f), f.split('/').pop(), c);
  if (q.folder === null && !q.unfiled) add('folder', 'is:unfiled', IS_NAMES.unfiled, loose);
  for (const [t, c] of [...tags].filter(([t]) => !q.tags.includes(t)).sort((a, b) => b[1] - a[1]).slice(0, 4)) add('tag', '#' + t, '#' + t, c);
  if (!q.dates.length) for (const [v, label] of DATES.slice(1)) {
    const [lo] = when(null, v), c = list.filter(n => n.updated >= lo).length;
    if (c && c < total) { add('date', 'edited:' + v, label, c); break; }
  }
  if (!q.has.includes('task')) add('has', 'has:task', HAS_NAMES.task, list.filter(HAS.task).length);
  return out;
}

// The filters already in a search, as {token, label}, so they can be shown and taken out one by one.
export function filtersIn(raw) {
  return tokens(raw).filter(t => !plainTerm(t) && !/^-?"/.test(t)).flatMap(token => {
    const m = /^(-?)(?:([a-z]+):)?(.*)$/is.exec(token), v = m[3].replace(/"/g, ''), k = (m[2] || '').toLowerCase(), low = v.toLowerCase();
    if (!v || v === '#') return [];
    const label = k === 'has' ? HAS_NAMES[low.replace(/s$/, '')] || v : k === 'is' ? IS_NAMES[low] || v
      : k === 'edited' ? DATES.find(d => d[0] === low)?.[1] || 'Edited ' + v : k === 'created' ? 'Made ' + v : k === 'tag' ? '#' + v : k === 'title' ? `Title has ${v}` : v;
    return [{ token, label: (m[1] ? 'Not ' : '') + label }];
  });
}
export const dropFilter = (raw, token) => { const l = tokens(raw), i = l.indexOf(token); return l.filter((_, k) => k !== i).join(' '); };
// A note is in one folder, so a folder replaces the one before it.
const PLACE = /^(?:in|folder):|^is:unfiled$/i;
export const addFilter = (raw, token) => [...tokens(raw).filter(t => t !== token && !(PLACE.test(token) && PLACE.test(t))), token].join(' ');

// Ways to finish the filter being typed at the end of a search (in:wo, #cli, has:), as {query, label, n, kind}. Nothing once it is a full one.
export function complete(raw, { folders = [], tags = [] } = {}) {
  const m = /(?:^|\s)(-?)(in:|folder:|tag:|#|has:|is:|edited:|created:)("[^"]*|[^\s"]*)$/i.exec(raw);
  if (!m) return [];
  const op = m[2].toLowerCase(), kind = op === 'in:' || op === 'folder:' ? 'folder' : op === '#' || op === 'tag:' ? 'tag' : 'other';
  const v = fold(m[3].replace('"', '')).trim(), pre = raw.slice(0, raw.length - m[0].trimStart().length), names = o => Object.entries(o).map(([key, label]) => ({ key, label }));
  const all = kind === 'folder' ? folders.map(([f, n]) => ({ key: f, short: rel(f), label: rel(f).replaceAll('/', ' / '), n }))
    : kind === 'tag' ? tags.map(([t, n]) => ({ key: t, label: '#' + t, n }))
    : op === 'has:' ? names(HAS_NAMES) : op === 'is:' ? names(IS_NAMES) : names(Object.fromEntries(DATES));
  if (v && all.some(o => fold(o.key) === v)) return [];
  const rank = o => { const k = fold(o.short ?? o.key); return k.startsWith(v) ? 0 : k.split('/').some(p => p.startsWith(v)) ? 1 : k.includes(v) || fold(o.label).includes(v) ? 2 : 3; };
  return all.map(o => ({ o, r: rank(o) })).filter(x => x.r < 3 && !x.o.key.includes('"')).sort((a, b) => a.r - b.r).slice(0, 7)
    .map(({ o }) => ({ query: `${pre}${m[1]}${op}${quoted(o.key)} `, label: o.label, n: o.n, kind }));
}

export function fuzzy(query, text, tight = false) {
  const q = fold(query), t = fold(text);
  if (!q) return 0;
  const direct = t.indexOf(q);
  if (direct === 0) return 1000;
  if (direct > 0) return 800 - direct;
  const w = q.replace(/\s+/g, '');
  let qi = 0, score = 0, streak = 0, first = -1, last = -1;
  for (let i = 0; i < t.length && qi < w.length; i++) {
    if (t[i] === w[qi]) {
      if (first < 0) first = i;
      last = i;
      streak++;
      score += 10 + streak * 4 + (i === 0 || /[\s/_-]/.test(t[i - 1]) ? 15 : 0);
      qi++;
    } else streak = 0;
  }
  return w && qi === w.length && !(tight && last - first + 1 > w.length * 2) ? score : -1;
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function mark(text, words, tag = 'mark') {
  const low = fold(text), hits = [];
  for (const w of words.filter(Boolean)) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) hits.push([i, i + w.length]);
  let out = '', at = 0;
  for (const [a, b] of hits.sort((x, y) => x[0] - y[0])) if (a >= at) { out += esc(text.slice(at, a)) + `<${tag}>${esc(text.slice(a, b))}</${tag}>`; at = b; }
  return out + esc(text.slice(at));
}

export function typos(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      low = Math.min(low, v);
    }
    if (low > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

function spread(q, t) {
  let i = 0, first = -1, last = -1;
  for (let k = 0; k < t.length && i < q.length; k++) if (t[k] === q[i]) { if (first < 0) first = k; last = k; i++; }
  return i === q.length ? last - first + 1 : Infinity;
}

export function findNotes(raw, notes, { limit = 12, not = null } = {}) {
  const q = fold(raw.trim()), words = tokenize(q), letters = q.replace(/\s+/g, '');
  const tpl = n => n.folder === 'Templates' || (n.folder || '').startsWith('Templates/');
  const pool = [...notes.values()].filter(n => !n.deleted && n.id !== not && !tpl(n) && n.title && !(n.color || '').split('-').includes('todo'));
  const now = Date.now(), fresh = n => Math.max(0, 30 - (now - n.updated) / 86400000) / 30;
  if (!q) return pool.sort((a, b) => b.updated - a.updated).slice(0, limit).map(note => ({ note, why: 'recent' }));
  const inText = words.length ? new Set(search(words.join(' '), new Map(pool.map(n => [n.id, n])), { limit: 400 }).map(n => n.id)) : new Set();
  const out = [];
  for (const n of pool) {
    const t = fold(n.title), tw = tokenize(t);
    const near = w => tw.some(x => x.startsWith(w)) ? 0
      : w.length >= 3 && t.includes(w) ? 0
      : w.length >= 4 ? Math.min(...tw.map(x => Math.min(typos(w, x, 2), typos(w, x.slice(0, w.length), 2)))) : 3;
    let score = 0, why = 'title';
    if (t === q) score = 1000;
    else if (t.startsWith(q)) score = 900 - Math.min(50, t.length - q.length);
    else if (words.length && words.every(w => tw.some(x => x.startsWith(w)))) score = 700 + (t.includes(q) ? 50 : 0);
    else if (t.includes(q)) score = 600;
    else if (words.length && words.every(w => near(w) <= (w.length >= 7 ? 2 : 1))) {
      const miss = words.reduce((s, w) => s + near(w), 0);
      score = miss ? 400 - miss * 30 : 500;
      if (miss) why = 'typo';
    } else if (letters.length >= 3 && spread(letters, t) <= letters.length * 2) score = 300 - spread(letters, t);
    else if (inText.has(n.id)) { score = 100; why = 'text'; }
    else continue;
    if ((n.color || '').split('-').includes('archived')) score -= 40;
    out.push({ note: n, why, score: score + fresh(n) * 20 });
  }
  return out.sort((a, b) => b.score - a.score || b.note.updated - a.note.updated).slice(0, limit);
}
