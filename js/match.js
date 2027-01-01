import * as store from './store.js';
import * as history from './history.js';
import { merge, common, hasConflict } from './merge.js';
import * as spaces from './spaces.js';

const key = s => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '');
const COPY = /(?:[ _-]+copy)?(?:[ _-]+\d+|[ _-]*\(\d+\))?$/i;

// Does a file name stand for this title? File names lose punctuation, get cut short, and gain " 2", "(1)" or " - Copy".
export function sameName(name, title) {
  const k = key(title);
  if (!k) return name.trim() === title.trim();
  return [name, name.replace(COPY, '')].some(x => {
    const q = key(x);
    return !!q && (q === k || (x.length >= 50 && k.startsWith(q)) || (title.length >= 100 && q.startsWith(k)));
  });
}

// The note text for a file. `byName` (a folder, a vault) also adds the file name above a heading that says something else.
export function titled(name, text, byName = false) {
  const head = !sameName(name, store.titleOf(text)) && (byName || !/^\s*#[ \t]+\S/.test(text));
  return { head, body: head ? above(name, text) : text };
}
const above = (name, text) => `# ${name}\n\n${text}`;

const content = body => {
  const lines = body.split('\n').map(l => l.trim()).filter(l => l && !/^#{1,6}\s/.test(l) && /[\p{L}\p{N}]/u.test(l));
  return lines[0] === store.titleOf(body) ? lines.slice(1) : lines;
};
// Two copies of one note: at least half of the shorter one's text, headings aside, is in the other.
export function alike(a, b) {
  let [x, y] = [content(a), content(b)];
  if (x.length > y.length) [x, y] = [y, x];
  const there = new Set(y), size = l => l.reduce((s, t) => s + t.length, 0);
  return size(x.filter(l => there.has(l))) * 2 >= size(x);
}

// Notes still free to be matched with a file, or with another copy of themselves.
export function pool(notes) {
  const texts = new Map(), titles = new Map(), within = new Map();
  const add = (m, k, n) => {
    if (!m.has(k)) m.set(k, new Set());
    m.get(k).add(n);
    within.set(n, [...within.get(n) || [], m.get(k)]);
  };
  const drop = n => within.get(n)?.forEach(s => s.delete(n));
  for (const n of notes) {
    add(texts, n.body.trimEnd(), n);
    if (n.title !== 'Untitled') add(titles, key(n.title), n);
  }
  const near = (set, folder) => { const l = [...set || []]; return l.find(n => n.folder === folder) || l[0] || null; };
  return {
    drop,
    exact: (body, folder) => near(texts.get(body.trimEnd()), folder),
    // A file's own text, with the name on top, or doubled up by builds before 232.
    file: (name, text, body, folder) => near(texts.get(body.trimEnd()), folder) || near(texts.get(text.trimEnd()), folder) || near(texts.get(above(name, text).trimEnd()), folder),
    similar(body, folder) {
      const t = store.titleOf(body);
      if (t === 'Untitled') return null;
      const all = [...titles.get(key(t)) || []].filter(n => alike(n.body, body)), here = all.filter(n => n.folder === folder);
      return here.length === 1 ? here[0] : all.length === 1 ? all[0] : null;
    },
  };
}

export const join = (mine, theirs, opts) => merge(common(mine, theirs), mine, theirs, { union: false, ...opts });

export function adopt(n, patch) {
  store.emit('adopting', n.id);
  store.update(n.id, patch);
  store.emit('adopted', n);
}

// Brings another copy's text into a note. `isBase` picks the version both started from; without one, a copy that is just
// an earlier version of the note changes nothing.
export async function fold(n, theirs, label, isBase, mine = 'Natino') {
  store.emit('adopting', n.id);
  if (n.body.trimEnd() === theirs.trimEnd()) return 0;
  const past = await history.own(n.id).catch(() => []);
  store.emit('adopting', n.id);
  const base = isBase && past.find(v => isBase(v.body));
  if (!isBase && past.some(v => v.body.trimEnd() === theirs.trimEnd())) return 0;
  const opts = { union: false, mine, theirs: label };
  const m = base ? merge(base.body, n.body, theirs, opts) : join(n.body, theirs, opts);
  if (m.text === n.body) return 0;
  store.emit('merging', { mine: store.plain(n), theirs: { ...store.plain(n), body: theirs, updated: n.updated + 1 } });
  store.update(n.id, { body: m.text });
  store.emit('adopted', n);
  return m.conflicts;
}

const TWICE = /^# ([^\n]+)\n+(?=# ([^\n]+))/;
// Without the file name builds before 232 put above a title that already said it.
export const undoubled = body => { const m = TWICE.exec(body); return m && sameName(m[1], store.titleOf('# ' + m[2])) ? body.slice(m[0].length) : body; };

// Notes that are copies of each other, as {into, rest, same}: `into` is the oldest, since an import or a sync makes the newer one.
export function copies(notes, group = () => '') {
  const sets = new Map(), text = new Map();
  for (const n of notes) {
    const t = undoubled(n.body).trimEnd(), title = store.titleOf(t);
    if (!t.replace(/^#+/, '').trim()) continue;
    text.set(n, t);
    const k = JSON.stringify([group(n), title === 'Untitled' ? t : key(title) || title]);
    sets.has(k) ? sets.get(k).push(n) : sets.set(k, [n]);
  }
  const near = (a, b) => text.get(a) === text.get(b) || (!hasConflict(text.get(a) + '\n' + text.get(b)) && content(text.get(a)).length > 0 && content(text.get(b)).length > 0 && alike(text.get(a), text.get(b)));
  const out = [];
  for (let l of sets.values()) {
    l.sort((a, b) => a.created - b.created || a.updated - b.updated);
    while (l.length > 1) {
      const [into, ...others] = l, rest = others.filter(n => near(into, n));
      if (rest.length) out.push({ into, rest, same: rest.every(n => text.get(n) === text.get(into)) });
      l = others.filter(n => !rest.includes(n));
    }
  }
  return out;
}

// The copies among your own notes: not locked, archived, a template or the to-do page, and only within one workspace.
export const copySets = () => copies(store.live().filter(n => { const m = store.meta(n); return !m.locked && !m.archived && !m.todo && !store.isTemplate(n); }), n => spaces.on() ? spaces.of(n.folder)?.id : '');

const day = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Merges the copies into one note and returns the ones that went in. It stops at the first conflict: a version has to be picked before more text can join.
export async function combine({ into, rest }) {
  const gone = [];
  let conflicts = 0;
  const own = undoubled(into.body);
  if (own !== into.body) adopt(into, { body: own });
  for (const n of rest) {
    const theirs = undoubled(n.body);
    if (conflicts && into.body.trimEnd() !== theirs.trimEnd()) continue;
    const past = await history.own(n.id).catch(() => []);
    if (past.some(v => undoubled(v.body).trimEnd() === into.body.trimEnd())) { if (into.body !== theirs) adopt(into, { body: theirs }); }
    else conflicts += await fold(into, theirs, `copy · ${day(n.updated)}`, null, `this note · ${day(into.updated)}`);
    gone.push(n);
  }
  const patch = {};
  if (!into.folder) { const f = gone.find(n => n.folder)?.folder; if (f) patch.folder = f; }
  if (!into.pinned && gone.some(n => n.pinned)) patch.pinned = true;
  if (Object.keys(patch).length) store.update(into.id, patch, { keep: true });
  gone.forEach(n => store.remove(n.id));
  return { gone, conflicts };
}
