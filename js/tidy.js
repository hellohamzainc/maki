// What Tidy up suggests. Nothing here changes a note: `words(note)` gives the set of folded words (tags too) a note is indexed under.
import { fold, typos } from './search.js';

const STOP = new Set(('the and for with that this from have has had was were are been but not you your our their they them its into about after before when what which who how why '
  + 'can could will would should just more most some any all each other than then there here also only very much many too out over under off onto between because while where '
  + 'need needs get got make made take use used using one two three new now next last first day week month today tomorrow yesterday time note notes todo idea ideas draft quick '
  + 'thing things thought thoughts something anything maybe really still even like want going back good great done test untitled http https www com').split(' '));
const useful = w => w.length > 2 && !STOP.has(w) && !/^[\d_'-]+$/.test(w);
// One form for recipe and recipes, story and stories, boxes and box.
export const stem = w => w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : /(?:ss|sh|ch|x|z)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && /[^su]s$/.test(w) ? w.slice(0, -1) : w;

// What each folder's notes have in common, from the notes already in one.
export function learn(filed, words) {
  const seen = new Map(), dirs = new Map(), titles = new Map(), all = filed.map(n => ({ n, ws: [...new Set([...words(n)].filter(useful).map(stem))] }));
  for (const { ws } of all) for (const w of ws) seen.set(w, (seen.get(w) || 0) + 1);
  const total = all.length, idf = w => Math.log((total + 1) / ((seen.get(w) || 0) + .5));
  const vec = ws => { const v = ws.map(w => [w, Math.max(0, idf(w))]), len = Math.hypot(...v.map(x => x[1])) || 1; return v.map(([w, x]) => [w, x / len]); };
  for (const { n, ws } of all) {
    let d = dirs.get(n.folder);
    if (!d) dirs.set(n.folder, d = { folder: n.folder, n: 0, sum: new Map(), in: new Map(), links: new Set(), name: fold(n.folder.split('/').pop()).split(/[^\p{L}\p{N}]+/u).filter(useful).map(stem) });
    d.n++;
    for (const [w, x] of vec(ws)) { d.sum.set(w, (d.sum.get(w) || 0) + x); d.in.set(w, (d.in.get(w) || 0) + 1); }
    for (const l of n.links) d.links.add(fold(l));
    titles.set(fold(n.title), n.folder);
  }
  for (const d of dirs.values()) d.len = Math.hypot(...d.sum.values()) || 1;
  return { dirs, vec, titles, seen, total };
}

const kin = (a, b) => a.startsWith(b + '/') || b.startsWith(a + '/');
// Folders for a note, best first, as {folder, score, why}. `why` is the words (or link) that point there.
export function rank(note, model, words) {
  const said = new Map([...words(note)].filter(useful).reverse().map(w => [stem(w), w])), ws = [...said.keys()], v = model.vec(ws), title = fold(note.title), out = [];
  const linked = new Set(note.links.map(l => model.titles.get(fold(l))).filter(Boolean));
  for (const d of model.dirs.values()) {
    const hits = v.filter(([w]) => d.sum.has(w)).map(([w, x]) => [w, x * d.sum.get(w) / d.len]).sort((a, b) => b[1] - a[1]);
    // Telling words are ones this folder uses at least twice as much as the rest do. One that only a single note there has says less, and in a big folder nothing.
    const others = Math.max(1, model.total - d.n), tell = hits.filter(([w]) => { const here = d.in.get(w); return here / d.n >= 2 * (model.seen.get(w) - here) / others; });
    const named = d.name.filter(w => ws.includes(w)), link = linked.has(d.folder) || d.links.has(title);
    const points = tell.reduce((s, [w]) => s + (d.in.get(w) > 1 ? 1 : d.n > 12 ? 0 : .67), 0) + (named.length ? 1 : 0) + (link ? 2 : 0);
    const score = hits.reduce((s, h) => s + h[1], 0) + (named.length ? .1 : 0) + (link ? .2 : 0);
    if (score > 0) out.push({ folder: d.folder, score, points, why: [...new Set([...link ? ['linked'] : [], ...named.map(w => said.get(w)), ...tell.map(h => said.get(h[0]))])].slice(0, 3) });
  }
  return out.sort((a, b) => b.points * b.score - a.points * a.score);
}

// The one folder a note clearly belongs in, or null when none stands out: two telling words at least, more for a long note, and well ahead of the next folder.
// A parent and its subfolder don't compete.
export function suggest(note, model, words) {
  const l = rank(note, model, words), [best] = l, long = [...words(note)].filter(useful).length;
  if (!best || best.points < 2 + Math.max(0, long - 25) * .05) return null;
  const rival = l.find(x => x !== best && !kin(x.folder, best.folder));
  return rival && (best.score < rival.score * 1.35 || best.points < rival.points * 1.35) ? null : best;
}

// Folders worth making for loose notes nothing fits: a tag three of them share, or a word in four of their titles.
export function gather(loose, taken = []) {
  const left = new Set(loose), used = new Set(taken.map(f => stem(fold(f.split('/').pop())))), out = [];
  const take = (keyOf, least) => {
    for (;;) {
      const by = new Map();
      for (const n of left) for (const [k, name] of new Map(keyOf(n))) { const g = by.get(k) || { name, notes: [] }; g.notes.push(n); by.set(k, g); }
      const best = [...by].filter(([k, g]) => !used.has(k) && g.notes.length >= least).sort((a, b) => b[1].notes.length - a[1].notes.length)[0];
      if (!best) return;
      used.add(best[0]);
      best[1].notes.forEach(n => left.delete(n));
      out.push({ folder: best[1].name[0].toUpperCase() + best[1].name.slice(1), notes: best[1].notes });
    }
  };
  take(n => n.tags.map(t => t.split('/')[0]).filter(t => useful(fold(t))).map(t => [stem(fold(t)), t]), 3);
  take(n => (n.title.match(/[\p{L}\p{N}]{4,}/gu) || []).filter(w => useful(fold(w))).map(w => [stem(fold(w)), w]), 4);
  return out;
}

// Tags that are one tag written several ways, from [tag, count] pairs: capitals, plurals, - and _, or a slip in a rare one. Most used first, capitals aside.
export function sameTags(counts) {
  const key = t => fold(t).replace(/[_-]/g, '').split('/').map(stem).join('/'), sets = new Map();
  for (const c of counts) { const k = key(c[0]); sets.has(k) ? sets.get(k).push(c) : sets.set(k, [c]); }
  const size = l => l.reduce((s, c) => s + c[1], 0), keys = [...sets.keys()].sort((a, b) => size(sets.get(b)) - size(sets.get(a)));
  for (const k of keys) {
    const rare = sets.get(k);
    if (!rare || k.length < 6 || size(rare) > 2) continue;
    const near = keys.find(o => o !== k && sets.has(o) && o[0] === k[0] && size(sets.get(o)) >= size(rare) * 3 && typos(k, o, 1) <= 1);
    if (near) { sets.get(near).push(...rare); sets.delete(k); }
  }
  return [...sets.values()].filter(l => l.length > 1).map(l => {
    const uses = new Map();
    for (const [t, c] of l) uses.set(fold(t), (uses.get(fold(t)) || 0) + c);
    return l.sort((a, b) => uses.get(fold(b[0])) - uses.get(fold(a[0])) || (a[0] !== fold(a[0])) - (b[0] !== fold(b[0])) || b[1] - a[1] || a[0].localeCompare(b[0]));
  });
}

// Next to nothing in it: under four words in all, and no picture, file, link, code or to-do.
export const thin = n => !n.links.length && !n.tags.length && !/!?\[[^\]]*\]\(|https?:|`|@remind|@every|^\s*[-*+] \[/m.test(n.body) && !/\d{3}|@/.test(n.body)
  && (n.body.replace(/^#+/, '').match(/[\p{L}\p{N}]+/gu) || []).length < 4;
