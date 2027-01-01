const K = 'npplus.spaces', C = 'npplus.space', T = 'npplus.space-tabs', E = 'npplus.spaces-on';
export const ARCHIVE = 'Archives';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
export const all = [].concat(read(K, [])).filter(s => s && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.root === 'string');
let hook = () => {};
export const onChange = fn => (hook = fn);
export function ensureArchive() {
  const had = all.find(s => s.archive) || all.find(s => s.root === ARCHIVE);
  if (had) { had.archive = true; return { space: had, made: false }; }
  const space = { id: 'archive', name: ARCHIVE, root: ARCHIVE, accent: 'graphite', archive: true };
  all.push(space);
  save();
  return { space, made: true };
}
let cur = read(C, null), en = read(E, all.length > 0) === true && all.length > 0;
const tabs = read(T, {}) || {};
const under = (f, r) => f === r || f.startsWith(r + '/');
const tpl = f => f === 'Templates' || f.startsWith('Templates/');
export const enabled = () => en;
export function enable(v) { en = !!v; write(E, en); hook(); }
export const list = () => en ? [...all.filter(s => !s.root), ...all.filter(s => s.root && !s.archive), ...all.filter(s => s.archive)] : [];
export const on = () => en && all.length > 0;
export const current = () => en ? all.find(s => s.id === cur) || all[0] || null : null;
export const archive = () => all.find(s => s.archive) || null;
export const root = () => current()?.root || '';
export const of = folder => all.find(s => s.root && under(folder || '', s.root)) || all.find(s => !s.root) || null;
export const has = n => !on() || tpl(n.folder || '') || of(n.folder) === current();
export const hasFolder = f => !on() || tpl(f) || of(f) === current();
export const rel = f => { const r = root(); return r && under(f, r) ? f.slice(r.length + 1) : f; };
export const save = () => { write(K, all); hook(); };
export const shared = () => ({ on: en, list: all.map(({ id, name, root, accent, archive }) => ({ id, name, root, accent, ...archive ? { archive: true } : {} })) });
export function replace(v) {
  all.splice(0, all.length, ...v.list);
  write(K, all);
  en = v.on && all.length > 0;
  write(E, en);
  if (!all.some(s => s.id === cur)) use(all.find(s => !s.root)?.id || all[0]?.id || null);
}
export function use(id) { cur = id; write(C, id); }
export const session = id => tabs[id] || null;
export function keep(id, s) { tabs[id] = s; write(T, tabs); }
export function base(name, accent) {
  if (!all.some(s => !s.root)) { all.unshift({ id: 'personal', name, root: '', accent }); save(); }
  return all.find(s => !s.root);
}
export function add(name, root, accent) {
  const id = Math.random().toString(36).slice(2, 10);
  all.push({ id, name, root, accent });
  save();
  return id;
}
export function drop(id) {
  const i = all.findIndex(s => s.id === id);
  if (i < 0 || all[i].archive || !all[i].root) return;
  all.splice(i, 1);
  delete tabs[id];
  write(T, tabs);
  save();
}
export function moveTo(folder, to) {
  const from = of(folder), r = from?.root || '', tail = r ? (folder === r ? '' : folder.slice(r.length + 1)) : folder;
  return [to.root, tail].filter(Boolean).join('/');
}
