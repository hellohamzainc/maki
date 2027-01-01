import * as remind from './remind.js';
import * as store from './store.js';
import { ICON, SHAPES, icon } from './icons.js';
import * as search from './search.js';
import * as tidy from './tidy.js';
import { copySets } from './match.js';
import * as live from './live.js';
import { apply as applyFormat } from './format.js';
import { diff, marker, hasConflict } from './merge.js';
import { render } from './md.js';
import * as graph from './graph.js';
import * as history from './history.js';
import * as files from './files.js';
import * as pick from './pick.js';
import * as spaces from './spaces.js';
import * as peer from './peer.js';
import * as reminders from './reminders.js';
import { BUILD, CHANGE } from './build.js';

const $ = id => document.getElementById(id);
const el = {
  app: $('app'), q: $('q'), count: $('count'), order: $('order'),
  list: $('list'), sizer: $('list-sizer'), rows: $('list-rows'), empty: $('empty'), stick: $('list-stick'),
  viewBtn: $('view-btn'), view: $('viewmenu'), trashBtn: $('trash-btn'), trashN: $('trash-n'),
  tabs: $('tabs'), modes: $('modes'), panes: $('panes'), editor: $('editor'), main: $('main'),
  live: $('live'), live2: $('live2'), stPos: $('st-pos'), findbar: $('findbar'), panes2: $('panes2'), canvas: $('panes').parentElement, blank: $('blank'), stats: $('stats'), rail: $('rail'), etools: $('etools'),
  outline: $('outline'), noteTags: $('note-tags'), linksOut: $('links-out'), blHead: $('bl-head'),
  backlinks: $('backlinks'), noteInfo: $('note-info'), pin: $('pin-btn'), more: $('more-btn'), railBtn: $('rail-btn'),
  sideBtn: $('side-btn'), toast: $('toast'), bubble: $('bubble'), ctx: $('ctxmenu'),
  palette: $('palette'), pScope: $('p-scope'), pInput: $('p-input'), pList: $('p-list'), pMs: $('p-ms'),
  settings: $('settings'), syncBtn: $('sync-btn'), syncLabel: $('sync-label'),
  clk: $('clk'), dte: $('dte'),
  stCount: $('st-count'), stMode: $('st-mode'),
  fWords: $('f-words'), fProg: $('f-prog'), fTime: $('f-time'),
  peek: $('peek-live'), hdoc: $('h-doc'), history: $('history'), todos: $('todos'), selbar: $('selbar'),
  side: $('sidebar'), scrim: $('scrim'), mnav: $('mnav'), sheet: $('tabsheet'), tsList: $('ts-list'),
};

let ROW = 104;
let HEAD = 34;
const PAD = 6;
const LS = 'npplus.ui';

export const state = {
  tabs: [], ptabs: [], active: null, scope: 'all', tags: new Set(), query: '', mode: 'live',
  rail: false, side: true, theme: 'light', accent: 'vermilion', clock: true, homeTab: true, modeBtns: false, status: false, details: true, solidNew: false, serifTitles: false, round: false, reuse: true, size: 16, face: 'sans', spacing: 'normal', smart: true, autofix: true,
  dense: 'standard', sort: 'edited', dir: 'desc', group: 'edited', pinTop: true,
  keys: { preset: 'web', custom: {} }, split: null, wrap: true, lines: false, start: 'tabs', sideW: 300, railW: 0, newTpl: '', newDir: '', dailyTpl: 'auto', dailyDir: 'Daily',
  fsort: 'az', forder: [], pinDirs: [], pinOrder: [],
};

export const STARTS = { tabs: 'Tabs you left open', recent: 'Last edited note', list: 'All notes', blank: 'Home' };

const DESKTOP = !!window.__TAURI__;
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
export const keyText = t => (MAC ? t.replace(/\bCtrl\+(?=(?:Shift\+)?Tab\b)/g, '⌃').replace(/\b(Ctrl|Alt|Shift)\b\+?/g, (_, k) => ({ Ctrl: '⌘', Alt: '⌥', Shift: '⇧' })[k]) : t).replace(/Arrow(Left|Right|Up|Down)/g, (_, d) => ({ Left: '←', Right: '→', Up: '↑', Down: '↓' })[d]);
export const SOLO = new URLSearchParams(location.search).get('solo') || window.__TAURI__?.window.getCurrentWindow().label.match(/^note-(.+)$/)?.[1] || null;
export const ACTIONS = [
  ['palette', 'Command palette', 'Ctrl+K', 'Ctrl+K'],
  ['help', 'Keyboard shortcuts', 'Ctrl+/', 'Ctrl+/'],
  ['switch', 'Quick switcher (recent notes first)', 'Ctrl+P', 'Ctrl+P'],
  ['new', 'New note', 'Ctrl+N', 'Alt+N'],
  ['close-tab', 'Close tab', 'Ctrl+W', 'Alt+W'],
  ['reopen-tab', 'Reopen closed tab', 'Ctrl+Shift+T', 'Alt+Shift+W'],
  ['next-tab', 'Next tab', 'Ctrl+Tab', 'Alt+PageDown'],
  ['prev-tab', 'Previous tab', 'Ctrl+Shift+Tab', 'Alt+PageUp'],
  ['tabs', 'List open tabs', 'Ctrl+Shift+A', 'Alt+Shift+A'],
  ['split', 'Split view', 'Ctrl+Shift+\\', 'Ctrl+Shift+\\'],
  ['search', 'Search notes', '/', '/'],
  ['mode', 'Live / Markdown', 'Ctrl+E', 'Ctrl+E'],
  ['sidebar', 'Toggle sidebar', 'Ctrl+\\', 'Ctrl+\\'],
  ['focus', 'Focus mode', 'Ctrl+Shift+F', 'Ctrl+Shift+F'],
  ['pin', 'Pin note', 'Ctrl+Shift+P', 'Ctrl+Shift+P'],
  ['lock', 'Lock or unlock note', 'Alt+Shift+K', 'Alt+Shift+K'],
  ['today', 'Today’s note', 'Alt+Shift+T', 'Alt+Shift+T'],
  ['prev-day', 'Previous daily note', '', ''],
  ['next-day', 'Next daily note', '', ''],
  ['workspace', 'Switch to workspace 1–9', 'Ctrl+Alt+1', 'Ctrl+Alt+1'],
  ['save', 'Save (and write back to an opened file)', 'Ctrl+S', 'Ctrl+S'],
  ['settings', 'Settings', 'Ctrl+,', 'Ctrl+,'],
  ['find', 'Find and replace in note', 'Ctrl+F', 'Ctrl+F'],
  ['search-all', 'Search the text of every note', 'Ctrl+Alt+F', 'Ctrl+Alt+F'],
  ['open-file', 'Open a text or Markdown file', 'Ctrl+O', 'Alt+O'],
  ['graph', 'Graph view', 'Ctrl+G', 'Alt+G'],
  ['wrap', 'Toggle word wrap', 'Alt+Z', 'Alt+Z'],
  ['lines', 'Toggle line numbers', 'Ctrl+Alt+L', 'Ctrl+Alt+L'],
  ['history', 'Version history', 'Ctrl+Alt+H', 'Ctrl+Alt+H'],
  ['reading', 'Reading view', 'Ctrl+Shift+R', 'Alt+Shift+R'],
  ['back', 'Back to where you were', MAC ? 'Ctrl+[' : 'Alt+ArrowLeft', MAC ? 'Ctrl+[' : 'Alt+ArrowLeft'],
  ['forward', 'Forward again', MAC ? 'Ctrl+]' : 'Alt+ArrowRight', MAC ? 'Ctrl+]' : 'Alt+ArrowRight'],
  ['home', 'Home', 'Alt+Shift+H', 'Alt+Shift+H'],
  ['tasks', 'Tasks', 'Alt+Shift+D', 'Alt+Shift+D'],
  ['calendar', 'Calendar', 'Alt+Shift+C', 'Alt+Shift+C'],
  ['tidy', 'Tidy up', '', ''],
  ['move-note', 'Move note to a folder', 'Ctrl+Shift+M', 'Alt+Shift+M'],
  ['label-note', 'Color label', 'Ctrl+Shift+L', 'Alt+Shift+L'],
  ['tag-note', 'Add a tag', 'Ctrl+Shift+3', 'Alt+Shift+3'],
  ['clear-format', 'Clear formatting of the selection', 'Ctrl+Shift+Backspace', 'Ctrl+Shift+Backspace'],
  ...DESKTOP ? [['quick', 'Quick note, from anywhere', 'Ctrl+Shift+Space', 'Ctrl+Shift+Space']] : [],
];
const CODES = { Backslash: '\\', Comma: ',', Period: '.', Slash: '/', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Backquote: '`', Space: 'Space' };
export const comboOf = e => {
  const k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : CODES[e.code] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  return ['Control', 'Shift', 'Alt', 'Meta', 'Dead', 'Unidentified'].includes(k) ? ''
    : [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
};
const COMBO = /^(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?(?:\S|[A-Z][A-Za-z0-9]{1,15})$/u;
export const validCombo = (id, c) => typeof c === 'string' && (c === '' || (COMBO.test(c) && (id !== 'quick' || /^(Ctrl|Alt)\+/.test(c)) && (id !== 'workspace' || /^(Ctrl|Alt)\+(.+\+)?1$/.test(c))));
const wsMods = () => keymap().workspace?.replace(/1$/, '') || '';
export const wsKeys = () => wsMods() && keyText(wsMods() + '1–9');
export const keymap = () => Object.fromEntries(ACTIONS.map(([id, , d, w]) => [id, state.keys.custom[id] ?? (state.keys.preset === 'web' ? w : d)]));
const kb = id => keymap()[id] ? keymap()[id].split(/\+(?!$)/) : undefined;
const keyHint = (label, id) => keymap()[id] ? `${label} (${keyText(keymap()[id])})` : label;
const SYNCED = ['theme', 'accent', 'mode', 'clock', 'homeTab', 'modeBtns', 'status', 'size', 'face', 'spacing', 'smart', 'autofix', 'sink', 'dense', 'sort', 'dir', 'group', 'pinTop', 'keys', 'wrap', 'lines', 'start', 'newTpl', 'newDir', 'dailyTpl', 'dailyDir', 'typewriter', 'details', 'solidNew', 'serifTitles', 'round', 'reuse', 'spell', 'spellLang', 'ignore', 'saved', 'fsort', 'forder', 'pinDirs', 'pinOrder'];
let onPrefs = () => {};
let onKeys = () => {};
export const setPrefsHook = fn => (onPrefs = fn);
export const setKeysHook = fn => (onKeys = fn);
let lastPrefs = '';
let prefsAt = +localStorage.getItem('npplus.prefs-at') || 0;
const ITEMS_AT = 'npplus.items-at';
let itemsAt = {}, applying = false, seeded = false;
try { itemsAt = JSON.parse(localStorage.getItem(ITEMS_AT) || '{}') || {}; } catch {}
const ITEMS = {
  spaces: [() => spaces.shared(), v => applySpaces(v), () => spaces.all.length > 0],
  folders: [() => extras, v => { extras = [...new Set([].concat(v || []).filter(f => typeof f === 'string').map(store.folderOf).filter(Boolean))].slice(0, 2000); saveExtras(true); paintNav(); }, () => extras.length > 0],
  goals: [() => goals, v => { goals = Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([id, g]) => /^[\w-]{1,64}$/.test(id) && +g > 0).map(([id, g]) => [id, Math.min(1e6, +g | 0)])); saveGoals(true); if (loaded && store.notes.get(loaded)) paintMeta(store.notes.get(loaded)); }, () => Object.keys(goals).length > 0],
  p2p: [() => peer.enabled(), v => peer.setEnabled(v === true), () => localStorage.getItem('npplus.p2p') !== null],
  trashAuto: [() => localStorage.getItem('npplus.trash-auto') !== '0', v => { try { localStorage.setItem('npplus.trash-auto', v === false ? '0' : '1'); } catch {} $('trash-auto')?.classList.toggle('off', v === false); }, () => localStorage.getItem('npplus.trash-auto') !== null],
};
spaces.onChange(() => itemChanged('spaces'));
const saveItemsAt = () => { try { localStorage.setItem(ITEMS_AT, JSON.stringify(itemsAt)); } catch {} };
export function itemChanged(k) {
  if (applying) return;
  itemsAt[k] = Math.max(Date.now(), (itemsAt[k] || 0) + 1);
  saveItemsAt();
  saveUI();
}
const seed = () => { if (!seeded) { seeded = true; for (const [k, [, , has]] of Object.entries(ITEMS)) if (!itemsAt[k] && has()) itemsAt[k] = 1; saveItemsAt(); } };
export const prefsSnapshot = () => {
  seed();
  return { prefs: { ...Object.fromEntries(SYNCED.map(k => [k, state[k]])), items: Object.fromEntries(Object.entries(ITEMS).map(([k, [get]]) => [k, { at: itemsAt[k] || 0, v: get() }])) }, at: prefsAt };
};

const { SCHEMES, hexOf } = window.natinoTheme;
const schemeArt = ([, , canvas, page, ink, accent], at = '') => `<g${at}><rect width="60" height="40" rx="5" fill="${canvas}"/><path d="M20 7h40v28a5 5 0 01-5 5H20z" fill="${page}"/><path d="M6 11h8M6 23h8M6 29h6" stroke="${ink}" stroke-opacity=".4" stroke-width="2"/><path d="M6 17h8" stroke="${accent}" stroke-width="3"/><path d="M27 15h17" stroke="${ink}" stroke-width="3"/><path d="M27 22h25M27 28h20" stroke="${ink}" stroke-opacity=".4" stroke-width="2"/></g>`;
const ACCENTS = { vermilion: ['Vermilion', '#F0542C'], blue: ['Blue', '#2F6FEB'], green: ['Green', '#1F9D5C'], violet: ['Violet', '#7C5CE6'], pink: ['Pink', '#E0457B'], amber: ['Amber', '#E59A12'], graphite: ['Graphite', '#3D3B36'] };
const DENSE = { tight: 'Tight', compact: 'Compact', standard: 'Standard' };
const SORTS = {
  edited: { label: 'Last edited', short: 'Edited', dir: 'desc', up: 'Oldest first', down: 'Newest first' },
  created: { label: 'Date created', short: 'Created', dir: 'desc', up: 'Oldest first', down: 'Newest first' },
  title: { label: 'Title', short: 'Title', dir: 'asc', up: 'A to Z', down: 'Z to A' },
  words: { label: 'Length', short: 'Length', dir: 'desc', up: 'Shortest first', down: 'Longest first' },
};
const GROUPS = { none: 'None', edited: 'Edited', created: 'Created', tag: 'Tag', folder: 'Folder' };
const FSORTS = { az: 'Name A→Z', za: 'Name Z→A', count: 'Most notes', recent: 'Recently edited', custom: 'Custom order' };

const PIN = icon('star', 'pin');
const OUT = ICON.right;
const BACK = ICON.left;
const CLIP = ICON.clip;
const FACES = { sans: 'var(--ui)', serif: '"Iowan Old Style", Charter, "Source Serif 4", Georgia, serif', book: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif', readable: '"Atkinson Hyperlegible", Verdana, "Segoe UI", Tahoma, sans-serif', mono: 'var(--mono)' };
const SPACING = { compact: 1.45, normal: 1.65, relaxed: 1.9 };

let rows = [];
let onCommand = () => {};
export const setCommandHandler = fn => (onCommand = fn);

const NUM = new Intl.NumberFormat('en-US'), num = n => NUM.format(n);
const countWords = s => (s.replace(/^([ \t]*(?:[-*+]|\d+[.)])[ \t]+)\[[ xX]\]/gm, '$1').match(/[\p{L}\p{N}']+/gu) || []).length;
let tzAt = NaN, dtfs = {};
const dtf = (k, o) => { const z = new Date().getTimezoneOffset(); if (z !== tzAt) { tzAt = z; dtfs = {}; } return dtfs[k] ||= new Intl.DateTimeFormat('en-US', o); };
const clock = d => dtf('t', { hour: 'numeric', minute: '2-digit' }).format(d);
const dayStart = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();

let vaultUnlocked = () => false;
export const setVaultProbe = fn => (vaultUnlocked = fn);

function saveUI() {
  if (SOLO) return;
  try {
    const { tabs, ptabs, active, mode, rail, side, theme, accent, scope, clock, homeTab, modeBtns, status, size, face, spacing, smart, autofix, sink, dense, sort, dir, group, pinTop, keys, split, wrap, lines, start, newTpl, newDir, dailyTpl, dailyDir, typewriter, details, solidNew, serifTitles, round, reuse, spell, spellLang, ignore, saved, lowBar, sideW, railW, fsort, forder, pinDirs, pinOrder } = state;
    localStorage.setItem(LS, JSON.stringify({ tabs, ptabs, active, mode, rail: rail || railBack, side, theme, accent, scope, clock, homeTab, modeBtns, status, size, face, spacing, smart, autofix, sink, dense, sort, dir, group, pinTop, keys, split, wrap, lines, start, newTpl, newDir, dailyTpl, dailyDir, typewriter, details, solidNew, serifTitles, round, reuse, spell, spellLang, ignore, saved, lowBar, sideW, railW, fsort, forder, pinDirs, pinOrder, deskSide }));
  } catch {}
  if (applying) return;
  const p = JSON.stringify(prefsSnapshot().prefs);
  if (p === lastPrefs) return;
  const first = !lastPrefs;
  lastPrefs = p;
  if (first) return;
  prefsAt = Date.now();
  try { localStorage.setItem('npplus.prefs-at', prefsAt); } catch {}
  onPrefs(JSON.parse(p), prefsAt);
}

export function applyRemotePrefs(prefs, at) {
  if (!prefs) return;
  seed();
  const ri = k => +prefs.items?.[k]?.at || 0;
  if (!(at > prefsAt)) {
    const take = Object.keys(ITEMS).filter(k => ri(k) > (itemsAt[k] || 0)), ahead = Object.keys(ITEMS).some(k => (itemsAt[k] || 0) > ri(k));
    if (!take.length && !ahead) return;
    applying = true;
    try { for (const k of take) { try { ITEMS[k][1](prefs.items[k].v); } catch (e) { console.error(e); } itemsAt[k] = ri(k); } } finally { applying = false; }
    saveItemsAt();
    if (ahead && at === prefsAt) { prefsAt = Math.max(Date.now(), at + 1); try { localStorage.setItem('npplus.prefs-at', prefsAt); } catch {} }
    lastPrefs = JSON.stringify(prefsSnapshot().prefs);
    return;
  }
  let s = {};
  try { s = JSON.parse(localStorage.getItem(LS) || '{}'); } catch {}
  const here = Object.fromEntries(Object.keys(state).filter(k => !SYNCED.includes(k)).map(k => [k, state[k]]));
  const was = { mode: state.mode, preset: state.keys.preset };
  readPrefs({ ...s, ...Object.fromEntries(SYNCED.filter(k => k in prefs).map(k => [k, prefs[k]])) });
  Object.assign(state, here);
  state.keys = { ...state.keys, preset: was.preset };
  const typing = document.activeElement?.closest?.('#live, #live2, #editor');
  if (typing) state.mode = was.mode;
  let ahead = false;
  applying = true;
  try {
    for (const [k, [, set]] of Object.entries(ITEMS)) {
      const r = prefs.items?.[k], mine = itemsAt[k] || 0;
      if (r && +r.at > mine) { try { set(r.v); } catch (e) { console.error(e); } itemsAt[k] = +r.at; }
      else if (mine > (+r?.at || 0)) ahead = true;
    }
  } finally { applying = false; }
  saveItemsAt();
  prefsAt = ahead ? Math.max(Date.now(), at + 1) : at;
  try { localStorage.setItem('npplus.prefs-at', prefsAt); } catch {}
  lastPrefs = JSON.stringify(prefsSnapshot().prefs);
  applyTheme();
  applyPrefs();
  if (state.mode !== was.mode) setMode(state.mode, false);
  refreshList();
  paintSettings();
  saveUI();
  onKeys();
}

export function loadUI() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(LS) || '{}'); } catch {}
  readPrefs(s);
  if (typeof s.deskSide === 'boolean') { deskSide = s.deskSide; if (!isMobile()) state.side = deskSide; }
  if (isMobile()) state.rail = false;
  else if (!ROOMY.matches && state.rail && state.side) { state.rail = false; railBack = true; }
  if (SOLO) {
    Object.assign(state, { tabs: [SOLO], active: SOLO, side: false, rail: false, split: null });
    document.documentElement.classList.add('solo');
  }
  applyTheme();
  applyPrefs();
  el.app.style.setProperty('--side-size', state.sideW + 'px');
  if (state.railW) el.app.style.setProperty('--rail-size', state.railW + 'px');
  toggleSide(state.side, false);
  el.app.classList.toggle('no-rail', !state.rail);
  setMode(state.mode, false);
  lastPrefs = JSON.stringify(prefsSnapshot().prefs);
  tick();
  setInterval(tick, 20000);
  new ResizeObserver(() => fitBar()).observe(document.querySelector('.bar-left'));
  document.fonts?.ready.then(() => fitBar());
  el.app.classList.remove('booting');
}

function readPrefs(s) {
  const k = s.keys && typeof s.keys === 'object' ? s.keys : {};
  Object.assign(state, {
    tabs: Array.isArray(s.tabs) ? s.tabs : [],
    ptabs: Array.isArray(s.ptabs) ? s.ptabs.filter(id => typeof id === 'string') : [],
    active: s.active || null,
    mode: s.mode === 'source' ? 'source' : 'live',
    rail: s.rail === true,
    side: s.side !== false && !isMobile(),
    theme: window.natinoTheme.scheme(s.theme),
    accent: window.natinoTheme.accent(s.accent),
    scope: s.scope === 'pinned' ? 'pinned' : 'all',
    // Builds before 243 stored this as `ambient`: clock, both, words or off.
    clock: typeof s.clock === 'boolean' ? s.clock : s.ambient !== 'off',
    homeTab: s.homeTab !== false,
    modeBtns: s.modeBtns === true,
    status: s.status === true,
    size: Math.min(22, Math.max(12, +s.size || 16)),
    face: FACES[s.face] ? s.face : 'sans',
    spacing: SPACING[s.spacing] ? s.spacing : 'normal',
    smart: s.smart !== false,
    autofix: s.autofix !== false,
    sink: s.sink === true,
    dense: DENSE[s.dense] ? s.dense : 'compact',
    sort: SORTS[s.sort] ? s.sort : 'edited',
    group: GROUPS[s.group] ? s.group : 'edited',
    pinTop: s.pinTop !== false,
    wrap: s.wrap !== false,
    lines: s.lines === true,
    start: Object.hasOwn(STARTS, s.start) ? s.start : 'tabs',
    newTpl: typeof s.newTpl === 'string' && /^[\w-]{0,64}$/.test(s.newTpl) ? s.newTpl : '',
    newDir: s.newDir === '/' ? '/' : (f => /^Templates(\/|$)/.test(f) ? '' : f)(store.folderOf(s.newDir)),
    dailyTpl: typeof s.dailyTpl === 'string' && /^[\w-]{0,64}$/.test(s.dailyTpl) ? s.dailyTpl : 'auto',
    dailyDir: typeof s.dailyDir === 'string' ? (f => /^Templates(\/|$)/.test(f) ? 'Daily' : f.slice(0, 120))(store.folderOf(s.dailyDir)) : 'Daily',
    typewriter: s.typewriter === true,
    details: s.details !== false,
    solidNew: s.solidNew === true,
    serifTitles: s.serifTitles === true,
    round: s.round === true,
    reuse: s.reuse !== false,
    spell: s.spell !== false,
    spellLang: typeof s.spellLang === 'string' && /^([a-z]{2,3}(-[A-Z]{2})?)?$/.test(s.spellLang) ? s.spellLang : '',
    ignore: Array.isArray(s.ignore) ? [...new Set(s.ignore.filter(w => typeof w === 'string').map(w => w.trim().toLowerCase()).filter(w => /^[\p{L}\p{N}'’-]{1,40}$/u.test(w)))].slice(0, 500) : [],
    saved: Array.isArray(s.saved) ? s.saved.filter(q => typeof q === 'string' && q.trim()).map(q => q.trim().slice(0, 200)).slice(0, 30) : [],
    lowBar: s.lowBar !== false,
    fsort: Object.hasOwn(FSORTS, s.fsort) ? s.fsort : 'az',
    pinDirs: fitOrder(Array.isArray(s.pinDirs) ? s.pinDirs.filter(f => typeof f === 'string' && f && f.length <= 200 && f === store.folderOf(f) && !/^Templates(\/|$)/.test(f)) : [], 3000),
    pinOrder: fitOrder(Array.isArray(s.pinOrder) ? s.pinOrder.filter(k => typeof k === 'string' && (/^[\w-]{1,64}$/.test(k) || k[0] === '/' && k.length > 1 && k.length <= 201 && k.slice(1) === store.folderOf(k.slice(1)))) : [], 3000),
    forder: fitOrder(Array.isArray(s.forder) ? s.forder.filter(f => typeof f === 'string' && f && f.length <= 200) : []),
    sideW: Math.min(440, Math.max(230, +s.sideW || 300)),
    railW: +s.railW ? Math.min(480, Math.max(200, +s.railW)) : 0,
    keys: {
      preset: k.preset === 'desktop' || k.preset === 'web' ? k.preset : DESKTOP ? 'desktop' : 'web',
      custom: Object.fromEntries(Object.entries(k.custom || {}).filter(([id, c]) => ACTIONS.some(a => a[0] === id) && validCombo(id, c))),
    },
    split: s.split && typeof s.split.id === 'string' ? { id: s.split.id, dir: s.split.dir === 'stack' ? 'stack' : 'side' } : null,
  });
  state.dir = s.dir === 'asc' || s.dir === 'desc' ? s.dir : SORTS[state.sort].dir;
}

function applyPrefs() {
  posSoon();
  const r = document.documentElement.style;
  r.setProperty('--read-size', state.size + 'px');
  r.setProperty('--read-h1', Math.round(state.size * 28 / 15) + 'px');
  r.setProperty('--read-h2', Math.round(state.size * 17 / 15) + 'px');
  r.setProperty('--read', FACES[state.face]);
  r.setProperty('--read-lh', SPACING[state.spacing] || 1.65);
  live.setSmart(state.smart);
  live.setAutofix(state.autofix);
  live.setSink(state.sink);
  el.app.classList.toggle('no-clock', !state.clock);
  el.app.classList.toggle('home-tab', state.homeTab);
  el.app.classList.toggle('mode-btns', state.modeBtns);
  el.app.classList.toggle('no-status', !state.status);
  el.app.classList.toggle('no-wrap', !state.wrap);
  el.app.classList.toggle('lines', state.lines);
  el.editor.wrap = state.wrap ? 'soft' : 'off';
  el.app.classList.toggle('bottom-bar', state.lowBar);
  el.app.classList.toggle('typewriter', state.typewriter);
  fitBar();
  el.app.classList.toggle('solid-new', state.solidNew);
  el.app.classList.toggle('serif-title', state.serifTitles);
  el.app.classList.toggle('round-check', state.round);
  paintStatus();
  for (const d of [el.live, el.live2, el.editor, el.peek]) {
    d.spellcheck = state.spell;
    state.spellLang ? d.setAttribute('lang', state.spellLang) : d.removeAttribute('lang');
  }
  if (live.setIgnored(state.ignore) && loaded) reload();
  scheduleGutter();
  placeFoot();
  applyRows();
}

function applyRows() {
  const keep = firstVisible();
  el.app.dataset.dense = state.dense;
  const cs = getComputedStyle(el.app);
  ROW = parseFloat(cs.getPropertyValue('--row')) || 104;
  HEAD = parseFloat(cs.getPropertyValue('--head')) || 34;
  if (!items.length) return;
  layout();
  el.list.scrollTop = keep ? offs[keep] : 0;
  paintRows();
}

const greeting = h => h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 22 ? 'Evening' : 'Night';

function paintSun(d) {
  const m = d.getHours() * 60 + d.getMinutes(), track = '<path class="sun-arc" d="M4 17a13 13 0 0126 0"/><path class="sun-ground" d="M2 17.5h30"/>';
  if (m < 360 || m > 1260) return `${track}<path class="moon" d="M19.6 4.2a5.2 5.2 0 104.6 7.6 4.2 4.2 0 01-4.6-7.6z"/>`;
  const a = Math.PI * (1 - (m - 360) / 900), x = (17 + 13 * Math.cos(a)).toFixed(1), y = (17 - 13 * Math.sin(a)).toFixed(1);
  return `${track}<circle class="sun-glow" cx="${x}" cy="${y}" r="6"/><circle class="sun-dot" cx="${x}" cy="${y}" r="3.6"/>`;
}

let sunAt = '';
function tick() {
  const d = new Date(), key = `${d.getHours()}:${Math.floor(d.getMinutes() / 5)}`;
  el.clk.textContent = clock(d);
  $('hello').textContent = greeting(d.getHours());
  if (key !== sunAt) { sunAt = key; $('sun').innerHTML = paintSun(d); }
  fitBar();
}

function fitBar() {
  const d = new Date(), part = w => d.toLocaleDateString('en-US', w), bar = el.dte.closest('.bar-left'), g = $('greet');
  const over = () => g.scrollWidth > g.clientWidth + 1 || bar.scrollWidth > bar.clientWidth + 1;
  placeNew();
  g.classList.remove('no-hello', 'no-sun', 'no-date');
  el.dte.textContent = `${d.getDate()} ${part({ month: 'long' })}`;
  if (over()) el.dte.textContent = `${d.getDate()} ${part({ month: 'short' })}`;
  for (const c of ['no-hello', 'no-sun', 'no-date']) if (over()) g.classList.add(c);
  if (g.classList.contains('no-hello') && !g.classList.contains('no-date')) {
    const short = el.dte.textContent;
    el.dte.textContent = `${d.getDate()} ${part({ month: 'long' })}`;
    if (over()) el.dte.textContent = short;
  }
  if (bar.scrollWidth > bar.clientWidth + 1) g.classList.add('no-hello');
}

function placeNew() {
  const wide = !isMobile() && state.side && !SOLO, box = el.side.querySelector('.side-new'), find = el.side.querySelector('.search');
  if (wide && find.parentNode !== box) box.prepend(find);
  else if (!wide && find.parentNode === box) $('nav').before(find);
  if (find.nextElementSibling?.id !== 'fchips') find.after($('fchips'));
  el.app.classList.toggle('find-row', wide);
  el.app.classList.toggle('greet-up', wide);
}

function addWords(n) {
  const k = dkey(Date.now());
  days[k] = Math.max(0, (days[k] || 0) + n);
  try { localStorage.setItem(DLS, JSON.stringify(days)); } catch {}
}

let toastTimer = 0;
export function toast(msg, ms = 1800, act) {
  el.toast.textContent = msg;
  if (act) {
    const b = el.toast.appendChild(document.createElement('button'));
    b.textContent = act.label;
    b.title = keyText(act.key || '');
    b.onclick = () => { el.toast.hidden = true; act.run(); };
  }
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.toast.hidden = true), ms);
  el.toast.onpointerenter = () => clearTimeout(toastTimer);
  el.toast.onpointerleave = () => { clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.toast.hidden = true), act ? 3000 : 1500); };
}

// With `list` ([{label, sub}]) it is a checklist, all ticked, and resolves to the ticked positions.
export function modal({ title, note = '', value, placeholder = '', ok = 'OK', danger = false, list = null }) {
  return new Promise(resolve => {
    const box = $('modal'), input = $('modal-in'), okb = $('modal-ok'), ask = value !== undefined;
    $('modal-title').textContent = title;
    $('modal-note').textContent = note;
    $('modal-note').hidden = !note;
    input.hidden = !ask;
    input.value = value ?? '';
    input.placeholder = placeholder;
    const pick = $('modal-list'), ticked = () => [...pick.querySelectorAll('input')].flatMap((c, i) => c.checked ? [i] : []);
    pick.hidden = !list;
    pick.innerHTML = (list || []).map(x => `<label><input type="checkbox" checked><span><b>${escapeHtml(x.label)}</b><small>${escapeHtml(x.sub)}</small></span></label>`).join('');
    pick.onchange = () => (okb.disabled = !ticked().length);
    okb.disabled = false;
    okb.textContent = ok;
    okb.className = 'btn ' + (danger ? 'dgr' : 'pri');
    box.hidden = false;
    layerPush('modal');
    requestAnimationFrame(() => ask ? (input.focus(), input.select()) : okb.focus());
    const done = v => {
      box.hidden = true;
      okb.disabled = false;
      layerPop('modal');
      box.onkeydown = okb.onclick = $('modal-cancel').onclick = box.firstElementChild.onclick = null;
      resolve(v);
    };
    const yes = () => okb.disabled || done(list ? ticked() : ask ? input.value : true);
    const no = () => done(ask || list ? null : false);
    okb.onclick = yes;
    $('modal-cancel').onclick = box.firstElementChild.onclick = no;
    box.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Enter' && e.target !== $('modal-cancel')) { e.preventDefault(); yes(); }
      else if (e.key === 'Escape') { e.preventDefault(); no(); }
    };
  });
}

let searchMs = 0;
let paintMs = 0;
let model = [];
let items = [];
let offs = new Float64Array(1);
let grpOf = new Int32Array(0);
const collapsed = new Set();

const facts = new Map();
function factsOf(n) {
  const key = n.updated + ':' + n.body.length;
  let f = facts.get(n.id);
  if (f && f.key === key) return f;
  const ts = tasksOf(n);
  f = { key, words: countWords(n.body), done: ts.filter(t => t.done).length, tasks: ts.length };
  facts.set(n.id, f);
  return f;
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const created = n => n.created || n.updated;
function comparator() {
  const sign = state.dir === 'asc' ? 1 : -1;
  const by = {
    edited: (a, b) => a.updated - b.updated,
    created: (a, b) => created(a) - created(b),
    title: (a, b) => collator.compare(a.title, b.title),
    words: (a, b) => factsOf(a).words - factsOf(b).words,
  }[state.sort];
  return (a, b) => sign * by(a, b) || b.updated - a.updated;
}

// Pins arranged by hand: state.pinOrder holds note ids and '/' + folder paths. Notes not in it yet go first, in the list's sort; folders go last.
const pinRank = () => { const at = new Map(state.pinOrder.map((k, i) => [k, i])); return k => at.get(k) ?? (k[0] === '/' ? 1e9 : -1); };
const pinCmp = cmp => { const rank = pinRank(); return (a, b) => rank(a.id) - rank(b.id) || cmp(a, b); };
const pinKeys = ids => { const rank = pinRank(); return [...ids, ...state.pinDirs.map(f => '/' + f)].sort((a, b) => rank(a) - rank(b)); };

const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' });
let bucketAt = 0, bucketDay = 0, bucketYear = 0;
const months = new Map();
function bucket(ts) {
  const now = Date.now();
  if (now - bucketAt > 1000) { bucketAt = now; bucketDay = dayStart(); bucketYear = new Date().getFullYear(); }
  const start = bucketDay;
  if (ts >= start) return ['Today', start];
  if (ts >= start - 864e5) return ['Yesterday', start - 864e5];
  if (ts >= start - 7 * 864e5) return ['Previous 7 days', start - 7 * 864e5];
  if (ts >= start - 30 * 864e5) return ['Previous 30 days', start - 30 * 864e5];
  const d = new Date(ts), y = d.getFullYear();
  if (y !== bucketYear) return [String(y), new Date(y, 0, 1).getTime()];
  const k = d.getMonth();
  if (!months.has(k) || months.get(k)[2] !== y) months.set(k, [MONTH.format(d), new Date(y, k, 1).getTime(), y]);
  const [label, at] = months.get(k);
  return [label, at];
}

function arrange(list) {
  const cmp = comparator(), pcmp = pinCmp(cmp);
  if (state.group === 'none') {
    list.sort((a, b) => (state.pinTop ? b.pinned - a.pinned : 0) || (state.pinTop && a.pinned ? pcmp : cmp)(a, b));
    return [{ key: '', label: '', notes: list }];
  }
  const groups = new Map();
  const put = (key, label, rank, tier, n) => {
    let g = groups.get(key);
    if (!g) groups.set(key, g = { key, label, rank, tier, notes: [] });
    g.notes.push(n);
  };
  for (const n of list) {
    if (state.pinTop && n.pinned) put('pinned', 'Pinned', 0, 0, n);
    else if (state.group === 'folder') put(n.folder || '/', n.folder || 'No folder', 0, n.folder ? 1 : 2, n);
    else if (state.group === 'tag') {
      if (!n.tags.length) put('untagged', 'Untagged', 0, 2, n);
      else for (const t of n.tags) put('#' + t, '#' + t, 0, 1, n);
    } else {
      const [label, rank] = bucket(state.group === 'created' ? created(n) : n.updated);
      put(label, label, rank, 1, n);
    }
  }
  const out = [...groups.values()];
  if (state.group === 'tag') for (const g of out) g.rank = g.notes.length;
  const flip = state.group === state.sort && state.dir === 'asc' ? -1 : 1;
  out.sort((a, b) => a.tier - b.tier || flip * (b.rank - a.rank) || collator.compare(a.label, b.label));
  for (const g of out) g.notes.sort(g.key === 'pinned' && !g.tier ? pcmp : cmp);
  return out;
}

function layout() {
  items = [];
  const at = [];
  for (const g of model) {
    let h = -1;
    if (g.label) { h = items.length; items.push({ grp: g }); at.push(h); }
    if (!collapsed.has(g.key)) for (const n of g.notes) { items.push(n); at.push(h); }
  }
  offs = new Float64Array(items.length + 1);
  for (let i = 0; i < items.length; i++) offs[i + 1] = offs[i] + (items[i].grp ? HEAD : ROW);
  grpOf = Int32Array.from(at);
  el.sizer.style.height = offs[items.length] + PAD * 2 + 'px';
}

let badgeN = -1;

export function refreshList() {
  const t0 = performance.now();
  const q = state.query.trim();
  const trash = state.scope === 'trash', arch = state.scope === 'archive', tpls = state.scope === 'templates', aside = trash || arch || tpls;
  let filtered = !!q, closest = false, narrow = '';
  for (const b of $('fchips').children) {
    const { view, q: f, place } = b.dataset, on = view ? atHome() && view === phoneView : place ? !q && state.scope === place : f === q;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  }
  showTree();
  if (trash) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    rows = store.trashed().filter(n => { if (!spaces.has(n)) return false; const t = n.body.toLowerCase(); return words.every(w => t.includes(w)); }).sort((a, b) => b.updated - a.updated);
    model = [{ key: '', label: '', notes: rows }];
  } else if (tpls) {
    rows = search.search(q + ' is:template', store.notes, { limit: 5000 }).sort((a, b) => q ? 0 : a.title.localeCompare(b.title));
    model = [{ key: '', label: '', notes: rows }];
  } else if (arch) {
    rows = search.search(q + ' is:archived', store.notes, { limit: 5000 });
    model = q ? [{ key: '', label: '', notes: rows }] : arrange(rows);
  } else {
    let filterQuery = q;
    if (state.tags.size) filterQuery += ' ' + [...state.tags].map(t => 'tag:' + t).join(' ');
    if (state.scope === 'pinned') filterQuery += ' is:pinned';
    filtered = !!filterQuery.trim();
    rows = filtered ? search.search(filterQuery, store.notes, { limit: 1e6 }) : store.live().filter(n => !store.meta(n).archived && !store.meta(n).todo && !isTemplate(n) && spaces.has(n));
    if (state.scope === 'tagged' && !state.tags.size) rows = rows.filter(n => n.tags.length);
    if (q && !rows.length) { rows = search.nearly(filterQuery, store.notes).map(x => x.note); closest = rows.length > 0; }
    model = q ? [closest ? { key: 'near', label: 'Closest, none has every word', notes: rows } : { key: '', label: '', notes: rows }] : arrange(rows);
    // The phone's own filter chips are searches too, and already say what they are.
    if (q && ![...$('fchips').children].some(b => b.dataset.q === q)) narrow = narrowHtml(q, closest ? [] : rows);
  }
  paintNarrow($('q-narrow'), narrow);
  $('fchips').classList.toggle('aside', !!narrow);
  searchMs = performance.now() - t0;
  layout();
  el.empty.hidden = rows.length > 0;
  el.empty.textContent = q ? 'No notes match.' : trash ? 'Trash is empty. Deleted notes wait here before they go for good.' : tpls ? 'No templates yet. Make one with New template, or add the starters.' : arch ? 'Nothing archived. Archive a note from its menu to tuck it away without deleting it.' : !q && state.scope === 'pinned' ? 'Nothing pinned yet. Pin a note from its ⋯ menu.'
    : filtered ? 'No notes match.' : state.scope === 'tagged' ? 'No tagged notes yet.' : 'No notes yet.';
  $('place').textContent = trash ? 'Trash' : arch ? 'Archive' : tpls ? 'Templates' : state.scope === 'pinned' ? 'Pinned'
    : state.scope === 'tagged' ? [...state.tags].map(t => '#' + t).join(' ') || 'Tagged notes' : 'All notes';
  el.count.textContent = closest ? '0 found' : q ? `${num(rows.length)} found` : num(rows.length);
  el.viewBtn.hidden = aside;
  $('archive-btn').classList.toggle('on', arch);
  $('tpl-btn').classList.toggle('on', tpls);
  $('trash-empty').hidden = !trash || !rows.length;
  $('tpl-new').hidden = $('tpl-starters').hidden = !tpls;
  $('tpl-starters').hidden = !tpls || rows.length > 0;
  el.order.textContent = q ? 'Best match' : SORTS[state.sort].short + (state.sort === 'title'
    ? (state.dir === 'asc' ? ' A–Z' : ' Z–A') : state.dir === 'asc' ? ' ↑' : ' ↓');
  el.trashBtn.classList.toggle('on', trash);
  if (picked.size) { const ok = new Set(rows.map(n => n.id)); for (const id of picked) if (!ok.has(id)) picked.delete(id); }
  paintRows();
  paintSel();
  const place = state.scope + '|' + [...state.tags];
  clearTimeout(countsT);
  if (place !== countsPlace) { countsPlace = place; paintCounts(); }
  else countsT = setTimeout(paintCounts, 150);
}

let countsT = 0, countsPlace = null;
function paintCounts() {
  clearTimeout(countsT);
  const nTrash = store.trashed().length;
  el.trashN.textContent = nTrash > 99 ? '99+' : nTrash || '';
  const nArch = store.live().filter(n => store.meta(n).archived).length, nDue = dueCount();
  $('archive-n').textContent = nArch > 99 ? '99+' : nArch || '';
  $('due-n').textContent = $('nv-due').textContent = nDue > 99 ? '99+' : nDue || '';
  $('nv-trash').textContent = nTrash ? num(nTrash) : '';
  $('nv-archive').textContent = nArch ? num(nArch) : '';
  $('m-due-n').textContent = nDue > 99 ? '99+' : nDue || '';
  reminders.paint();
  paintHome();
  if (!el.todos.hidden && !el.todos.querySelector('.td-edit')) paintTodos();
  paintTidy();
  if (nDue !== badgeN && navigator.setAppBadge && !SOLO) { badgeN = nDue; (nDue ? navigator.setAppBadge(nDue) : navigator.clearAppBadge()).catch(() => {}); }
  paintNav();
  paintSaved();
  paintStatus();
}

const picked = new Set();
let anchor = null, cursor = null;

function moveCursor(dir, extend, fresh) {
  const at = fresh ? -1 : items.findIndex(it => !it.grp && it.id === (cursor ?? state.active));
  let j = at < 0 ? (dir > 0 ? -1 : items.length) : at;
  do j += dir; while (j >= 0 && j < items.length && items[j].grp);
  if (j < 0 || j >= items.length) return;
  cursor = items[j].id;
  if (extend) {
    if (at > -1) picked.add(items[at].id);
    picked.add(cursor);
    anchor = cursor;
  }
  const y = offs[j] + PAD, top = el.list.scrollTop + (state.group !== 'none' ? HEAD : 0);
  if (y < top) el.list.scrollTop -= top - y;
  else if (y + ROW > el.list.scrollTop + el.list.clientHeight) el.list.scrollTop = y + ROW - el.list.clientHeight;
  paintRows();
  paintSel();
}

function paintSel() {
  el.selbar.hidden = !picked.size;
  picked.size ? layerPush('select') : layerPop('select');
  for (const r of el.rows.children) r.classList.toggle('picked', picked.has(r.dataset.id));
  for (const r of $('nav').querySelectorAll('.nt')) r.classList.toggle('picked', picked.has(r.dataset.note));
  if (!picked.size) return;
  const trash = state.scope === 'trash';
  $('sel-n').textContent = `${num(picked.size)} selected`;
  for (const b of el.selbar.querySelectorAll('[data-sel]')) b.hidden = trash ? ['folder', 'pin', 'archive', 'label', 'merge'].includes(b.dataset.sel) : b.dataset.sel === 'restore' || (b.dataset.sel === 'merge' && picked.size < 2);
  const say = (k, label, title = label) => { const b = el.selbar.querySelector(`[data-sel="${k}"]`); b.title = title; b.querySelector('span').textContent = label; };
  say('archive', state.scope === 'archive' ? 'Unarchive' : 'Archive');
  say('pin', [...picked].some(id => !store.notes.get(id)?.pinned) ? 'Pin' : 'Unpin');
  say('trash', trash ? 'Delete forever' : 'Delete', trash ? 'Delete forever (Delete)' : 'Move to trash (Delete)');
  el.selbar.querySelector('[data-sel="all"]').hidden = picked.size >= rows.length;
}

function clickRow(e, id) {
  if (e.shiftKey) {
    const list = [...new Set(listed())];
    const a = list.indexOf(anchor ?? state.active), b = list.indexOf(id);
    if (!e.ctrlKey && !e.metaKey) picked.clear();
    if (a < 0) picked.add(id); else for (let i = Math.min(a, b); i <= Math.max(a, b); i++) picked.add(list[i]);
    return paintSel();
  }
  if (e.ctrlKey || e.metaKey || (picked.size && (isMobile() || matchMedia('(pointer: coarse)').matches))) {
    if (!picked.size && !isMobile() && state.active && state.active !== id && rows.some(n => n.id === state.active)) picked.add(state.active);
    picked.has(id) ? picked.delete(id) : picked.add(id);
    anchor = id;
    return paintSel();
  }
  if (picked.size) { picked.clear(); paintSel(); }
  anchor = cursor = id;
  openNote(id, { browse: true });
}

function selAct(act) {
  const ids = [...picked];
  if (act === 'all') { rows.forEach(n => picked.add(n.id)); return paintSel(); }
  if (act === 'none') { picked.clear(); return paintSel(); }
  if (!ids.length) return;
  if (act === 'folder') {
    const r = el.selbar.querySelector('[data-sel="folder"]').getBoundingClientRect();
    return folderMenu(r.left, r.bottom + 6, ids, r.top - 6);
  }
  if (act === 'archive') { picked.clear(); paintSel(); return archive(ids, state.scope !== 'archive'); }
  if (act === 'label') {
    const r = el.selbar.querySelector('[data-sel="label"]').getBoundingClientRect();
    return labelMenu(r.left, r.bottom + 6, ids, r.top - 6);
  }
  if (act === 'pin') {
    const pin = ids.some(id => !store.notes.get(id)?.pinned);
    ids.forEach(id => store.update(id, { pinned: pin }, { silent: true, keep: true }));
    refreshList();
    if (ids.includes(state.active)) loadActive();
    return toast(`${pin ? 'Pinned' : 'Unpinned'} ${num(ids.length)} note${ids.length === 1 ? '' : 's'}`);
  }
  if (act === 'merge') ids.splice(0, ids.length, ...new Set(items.filter(it => !it.grp && picked.has(it.id)).map(n => n.id)));
  picked.clear();
  paintSel();
  if (act === 'merge') onCommand('merge-notes', ids);
  if (act === 'restore') {
    ids.forEach(id => store.restore(id));
    refreshList();
    return toast(`Restored ${num(ids.length)} note${ids.length === 1 ? '' : 's'}`, 6000, ids.length === 1 ? { label: 'Open', run: () => openNote(ids[0]) } : undefined);
  }
  if (act === 'trash') onCommand(state.scope === 'trash' ? 'purge-many' : 'delete-many', ids);
  paintSel();
}

const excerpt = n => (n.body.includes('\n') ? n.body : '')
  .substr(n.body.indexOf('\n') + 1, 4000)
  .replace(/```[\s\S]*?(?:```|$)/g, ' ')
  .replace(/^==⇅ .*$/gm, ' ')
  .replace(/^.*$/gm, l => l.includes('-') && /^[ \t|:-]+$/.test(l) ? ' ' : l)
  .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
  .replace(/\[[ xX]\]/g, '')
  .replace(/@remind\s+\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?/gi, '')
  .replace(/(^|\s)@pin\b/gi, '$1')
  .replace(/\\(.)/g, '$1')
  .replace(/(^|\s)#[\p{L}\p{N}_/-]+/gu, ' ')
  .replace(/[#>*_`|~=[\]-]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 180) || '—';

const fmt = ts => {
  const d = new Date(ts), start = dayStart();
  if (ts >= start) return clock(d);
  if (ts >= start - 864e5) return 'Yesterday';
  if (ts >= start - 6 * 864e5) return dtf('w', { weekday: 'short' }).format(d);
  return d.getFullYear() === new Date().getFullYear() ? dtf('md', { month: 'short', day: 'numeric' }).format(d) : dtf('mdy', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
};

const edited = ts => ts >= dayStart() ? 'today ' + clock(new Date(ts))
  : ts >= dayStart() - 864e5 ? 'yesterday ' + clock(new Date(ts))
  : (d => dtf('w', { weekday: 'short' }).format(d) + ' ' + d.getDate() + ' ' + dtf('m', { month: 'short' }).format(d)
    + (d.getFullYear() === new Date().getFullYear() ? '' : ' ' + d.getFullYear()))(new Date(ts));

const hue = store.hue;
const CHEV = ICON.chevdown;
const ROW_HTML = '<div class="rt"></div><div class="rf"><span class="rd"></span></div><div class="rx"></div>';
const GRP_HTML = CHEV + '<span class="gl"></span><i class="gc"></i>';

function firstVisible() {
  const top = el.list.scrollTop - PAD;
  let lo = 0, hi = items.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (offs[m + 1] <= top) lo = m + 1; else hi = m; }
  return Math.min(lo, Math.max(0, items.length - 1));
}

function paintRows() {
  const t0 = performance.now();
  const top = el.list.scrollTop - PAD;
  const lo = firstVisible();
  const first = Math.max(0, lo - 3);
  let last = lo;
  while (last < items.length && offs[last] < top + el.list.clientHeight) last++;
  last = Math.min(items.length, last + 3);
  const need = Math.max(0, last - first);
  const pool = el.rows.children;
  while (pool.length < need) el.rows.appendChild(document.createElement('div'));
  while (pool.length > need) el.rows.lastChild.remove();

  const useCreated = state.scope !== 'trash' && (state.sort === 'created' || state.group === 'created');
  const day = dayStart(), tall = isPhone();
  for (let i = 0; i < need; i++) {
    const it = items[first + i];
    const node = pool[(first + i) % need];
    const kind = it.grp ? 'grp' : 'row';
    if (node.dataset.kind !== kind) {
      node.dataset.kind = node.className = kind;
      node.innerHTML = kind === 'row' ? ROW_HTML : GRP_HTML;
      node.draggable = kind === 'row';
      node.removeAttribute('title');
      node._stamp = '';
    }
    node.style.transform = `translateY(${PAD + offs[first + i]}px)`;
    if (it.grp) { paintGroup(node, it.grp); continue; }
    const n = it;
    const [t, f, x] = node.children;
    const ts = useCreated ? created(n) : n.updated;
    const cl = node.classList;
    node.dataset.id = n.id;
    cl.toggle('sel', n.id === state.active);
    cl.toggle('pinned', !!n.pinned);
    cl.toggle('picked', picked.has(n.id));
    const m = store.meta(n);
    m.label ? node.style.setProperty('--lc', store.LABELS[m.label]) : node.style.removeProperty('--lc');
    cl.toggle('labeled', !!m.label);
    cl.toggle('locked', m.locked);
    cl.toggle('kb', n.id === cursor);
    cl.toggle('fresh', fresh.has(n.id));
    node.title = fresh.has(n.id) ? 'Changed on another device' : '';
    cl.toggle('in-pins', n.pinned && state.pinTop && state.group !== 'none');
    const stamp = `${n.id}|${n.updated}|${n.rev}|${ts}|${day}|${tall}`;
    if (node._stamp === stamp) continue;
    node._stamp = stamp;
    t.innerHTML = (n.pinned ? PIN : '') + (n.icon ? `<i class="ri">${n.icon}</i>` : '') + `<span>${escapeHtml(n.title)}</span>`;
    f.firstChild.textContent = fmt(ts);
    const dir = tall && spaces.rel(n.folder || '');
    x.innerHTML = tall ? (dir ? `<b>${escapeHtml(leaf(dir))}</b>` : '') + escapeHtml(excerpt(n).replace(/^—$/, 'No more text')) : '';
  }
  paintStick(lo, top + PAD);
  paintMs = performance.now() - t0;
}

function paintGroup(node, g) {
  node.dataset.g = g.key;
  node.classList.toggle('shut', collapsed.has(g.key));
  node.lastChild.previousSibling.textContent = g.label;
  node.lastChild.textContent = num(g.notes.length);
}

function paintStick(lo, top) {
  const h = items.length ? grpOf[lo] : -1;
  if (h < 0 || offs[h] + PAD >= top) { el.stick.hidden = true; return; }
  el.stick.hidden = false;
  if (el.stick.dataset.kind !== 'grp') { el.stick.dataset.kind = 'grp'; el.stick.innerHTML = GRP_HTML; }
  paintGroup(el.stick, items[h].grp);
  let shift = 0;
  for (let j = lo + 1; j < items.length && offs[j] + PAD < top + HEAD; j++)
    if (items[j].grp) { shift = offs[j] + PAD - top - HEAD; break; }
  el.stick.style.transform = shift ? `translateY(${shift}px)` : '';
}

function toggleGroup(key) {
  const h = items.findIndex(it => it.grp && it.grp.key === key);
  collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key);
  layout();
  if (h > -1 && el.list.scrollTop > offs[h] + PAD) el.list.scrollTop = offs[h];
  paintRows();
}

function paintView() {
  if (el.view.hidden) return;
  const s = SORTS[state.sort];
  for (const b of $('vm-sort').children) {
    const on = b.dataset.sort === state.sort;
    b.classList.toggle('on', on);
    b.querySelector('.dir').textContent = on ? (state.dir === 'asc' ? s.up : s.down) : '';
  }
  for (const b of $('vm-group').children) b.classList.toggle('on', b.dataset.group === state.group);
  $('vm-pintop').querySelector('.swx').classList.toggle('off', !state.pinTop);
  for (const b of $('vm-dense').children) b.classList.toggle('on', b.dataset.dense === state.dense);
}

function setDense(d) {
  state.dense = d;
  applyRows();
  saveUI();
  paintView();
  paintSettings();
}

function openView() {
  el.view.hidden = false;
  layerPush('view');
  el.viewBtn.classList.add('on');
  paintView();
  const r = el.viewBtn.getBoundingClientRect();
  const side = el.list.getBoundingClientRect();
  const w = el.view.offsetWidth;
  const h = el.view.offsetHeight;
  let x = side.right + 10, y = r.top - 6;
  if (x + w > innerWidth - 8) { x = r.right - w; y = r.bottom + 6; }
  const vv = visualViewport, vt = vv?.offsetTop || 0, vh = vv?.height || innerHeight;
  el.view.style.maxHeight = vh - 16 + 'px';
  x = Math.max(8, Math.min(x, innerWidth - w - 8));
  y = Math.max(vt + 8, Math.min(y, vt + vh - Math.min(h, vh - 16) - 8));
  el.view.style.transform = `translate(${x}px, ${y}px)`;
}

function closeView() {
  if (el.view.hidden) return;
  el.view.hidden = true;
  layerPop('view');
  el.viewBtn.classList.remove('on');
}

function setSort(sort) {
  if (state.sort === sort) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
  else { state.sort = sort; state.dir = SORTS[sort].dir; }
  afterView();
}

function setGroup(group) {
  state.group = group;
  collapsed.clear();
  afterView();
}

function afterView() {
  el.list.scrollTop = 0;
  refreshList();
  saveUI();
  paintView();
  paintSettings();
}

function bindView() {
  $('vm-dense').innerHTML = $('set-dense').innerHTML = Object.entries(DENSE).map(([id, name]) => `<button data-dense="${id}">${name}</button>`).join('');
  el.viewBtn.onclick = () => (el.view.hidden ? openView() : closeView());
  $('read-chip').onclick = () => toggleReading(false);
  $('lock-chip').onclick = () => loaded && lockNote(loaded, false);
  $('tpl-chip').onclick = () => loaded && onCommand('use-template', loaded);
  $('trash-bar').onclick = e => {
    const act = e.target.closest('[data-tr]')?.dataset.tr, id = loaded;
    if (!act || !id) return;
    if (act === 'purge') return onCommand('purge-many', [id]);
    store.restore(id);
    refreshList();
    loadActive();
    toast('Restored');
  };
  $('tpl-new').onclick = () => onCommand('new-template');
  $('tpl-starters').onclick = () => onCommand('starter-templates');
  for (const b of [$('tpl-btn'), $('archive-btn'), el.trashBtn]) b.onclick = () => { setScope(state.scope === b.dataset.nav ? 'all' : b.dataset.nav); toggleSide(true); leaveHome(); };
  el.view.addEventListener('click', e => {
    const b = e.target.closest('[data-sort], [data-group], [data-dense], #vm-pintop');
    if (!b) return;
    if (b.dataset.dense) setDense(b.dataset.dense);
    else if (b.dataset.sort) setSort(b.dataset.sort);
    else if (b.dataset.group) setGroup(b.dataset.group);
    else { state.pinTop = !state.pinTop; afterView(); }
  });
  addEventListener('pointerdown', e => {
    if (!el.view.hidden && !el.view.contains(e.target) && !el.viewBtn.contains(e.target)) closeView();
  }, true);
  addEventListener('resize', closeView);
}

function toggleSaved(q) {
  if (!q) return;
  const had = state.saved.includes(q);
  state.saved = had ? state.saved.filter(s => s !== q) : [...state.saved, q].slice(-30);
  saveUI();
  paintSaved();
  paintNav();
  toast(had ? 'Saved search removed' : 'Search saved to the sidebar');
}

function paintSaved() {
  const q = state.query.trim(), on = state.saved.includes(q);
  $('q-save').hidden = !q;
  $('q-clear').hidden = !state.query;
  $('q-save').classList.toggle('on', on);
  $('q-save').title = on ? 'Remove saved search' : 'Save this search';
}

function paintStatus() {
  const c = store.live().length;
  const perf = state.details;
  el.stCount.textContent = perf ? `${num(c)} notes indexed · search ${searchMs.toFixed(1)} ms · repaint ${paintMs.toFixed(1)} ms` : `${num(c)} note${c === 1 ? '' : 's'}`;
  el.stMode.textContent = perf ? `${state.mode === 'live' ? 'Live preview' : 'Markdown source'} · UTF-8 ·` : '';
  const conf = store.live().filter(n => hasConflict(n.body)).length;
  $('st-conf').hidden = !conf;
  $('st-conf').textContent = `⇅ ${num(conf)} conflict${conf === 1 ? '' : 's'}`;
}

let tabShown, tabsFrame = 0, tabsLen = 0;
const fadeTabs = () => { const t = el.tabs; t.classList.toggle('fade-l', t.scrollLeft > 1); t.classList.toggle('fade-r', t.scrollLeft + t.clientWidth < t.scrollWidth - 1); };
const tabsSoon = () => tabsFrame || (tabsFrame = requestAnimationFrame(() => { tabsFrame = 0; paintTabs(); }));
export function paintTabs() {
  cancelAnimationFrame(tabsFrame);
  tabsFrame = 0;
  const map = keymap();
  state.ptabs = state.ptabs.filter(id => state.tabs.includes(id));
  el.tabs.innerHTML = state.tabs.map(id => {
    const n = store.notes.get(id);
    if (!n) return '';
    const unsaved = files.pending(id), pin = state.ptabs.includes(id);
    return `<div class="tab${id === state.active ? ' on' : ''}${pin ? ' pinned' : ''}${split?.id === id ? ' split' : ''}${unsaved ? ' unsaved' : ''}" data-id="${id}" title="${escapeAttr(n.title + (unsaved ? ` · changes not saved to ${files.of(id).name}` : ''))}">${pin ? `<i class="ti">${n.icon || escapeHtml([...n.title][0] || '•')}</i>` : `${n.icon ? `<i class="ti">${n.icon}</i>` : ''}<span>${
      escapeHtml(n.title)}</span><span class="x" data-close="${id}" title="Close tab (${escapeAttr(keyText(map['close-tab'] || ''))})">&#10005;</span>`}</div>`;
  }).join('');
  $('tabs-end').innerHTML = `<button class="tab-new" data-new title="New note (${escapeAttr(keyText(map.new || ''))})">+</button>`
    + (state.tabs.length > 1 ? `<button class="tab-list" data-list title="All open tabs (${escapeAttr(keyText(map.tabs || ''))})">${state.tabs.length}<span>&nbsp;open</span>${ICON.chevdown}</button>` : '');
  $('home-tab').classList.toggle('on', !state.active);
  $('home-tab').title = keyHint('Home', 'home');
  $('side-new-key').textContent = keyText(map.new || '');
  $('side-new').title = keyHint('New note', 'new');
  for (const [id, act, label] of [['find-btn', 'palette', 'Search notes and commands'], ['graph-btn', 'graph', 'Graph view'], ['settings-btn', 'settings', 'Settings'], ['cap-settings', 'settings', 'Settings'], ['split-close', 'split', 'Close split'], ['f-exit', 'focus', 'Exit focus mode']]) $(id).title = keyHint(label, act);
  const tabsMoved = state.active !== tabShown || state.tabs.length !== tabsLen;
  if (state.active !== tabShown) { tabShown = state.active; el.tabs.querySelector('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  if (tabsMoved) { tabsLen = state.tabs.length; requestAnimationFrame(fadeTabs); }
  const n = store.notes.get(state.active);
  document.title = n ? `${n.title} · Natino` : 'Natino';
  $('m-title-t').textContent = n ? n.title : 'Natino';
  $('m-open-n').textContent = state.tabs.length > 99 ? '99+' : state.tabs.length || '';
  if (!el.sheet.hidden) paintSheet();
}

export function openSheet() {
  closeCtx();
  if (isMobile()) { if (!isPhone()) toggleSide(false, false); if (state.rail) toggleRail(false, false); }
  document.activeElement?.closest?.('#live, #live2, #editor')?.blur();
  el.sheet.hidden = false;
  layerPush('sheet');
  paintMnav();
  paintSheet();
  el.tsList.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}

export function closeSheet() {
  if (el.sheet.hidden) return;
  el.sheet.hidden = true;
  paintMnav();
  layerPop('sheet');
  guardTap();
  el.sheet.lastElementChild.style.transform = '';
}

function paintSheet() {
  const notes = state.tabs.map(id => store.notes.get(id)).filter(Boolean);
  el.tsList.innerHTML = notes.length ? notes.map(n => `<div class="ts-slot"><span class="ts-act close">Close</span><span class="ts-act more">Options</span><div class="ts-row${n.id === state.active ? ' on' : ''}" data-id="${n.id}"><div><b class="ts-t">${
    escapeHtml(n.title)}</b><span class="ts-s">${escapeHtml('Edited ' + edited(n.updated) + ': ' + (excerpt(n).slice(0, 90) || 'Empty'))}</span></div>`
    + `<button class="ts-x" data-more aria-label="More for ${escapeAttr(n.title)}">${ICON.more}</button>`
    + `<button class="ts-x" data-close aria-label="Close ${escapeAttr(n.title)}">${ICON.x}</button></div></div>`).join('')
    : '<p class="ts-empty">No notes open. Pick one from Notes, or start a new one.</p>';
  $('ts-all').hidden = notes.length < 2;
}

const paintMnav = () => {
  const free = el.settings.hidden && el.todos.hidden && el.sheet.hidden && $('cal').hidden && $('tidy').hidden;
  el.mnav.querySelector('[data-m=notes]').classList.toggle('on', state.side && free);
  el.mnav.querySelector('[data-m=home]').classList.toggle('on', !state.side && !state.active && free);
};
const navOn = (m, on) => {
  el.mnav.querySelector(`[data-m=${m}]`).classList.toggle('on', on);
  paintMnav();
};

function rowMenu(row) {
  const r = row.getBoundingClientRect();
  openCtx(r.right - 8, r.top + r.height / 2, row.dataset.id, 'tab');
}

const nav = window.history;
const SID = Math.random().toString(36).slice(2);
const layers = [];
let popping = false, reopening = false, pending = 0;
const queued = [];
nav.replaceState({ sid: SID, n: 0 }, '');
const CLOSE = {
  note: () => toggleSide(true),
  side: () => toggleSide(false),
  pagelist: () => toTree(),
  rail: () => toggleRail(false),
  sheet: () => closeSheet(),
  palette: () => dismissPalette(),
  settings: () => closeSettings(),
  'set-pane': () => openSettings(),
  history: () => closeHistory(),
  version: () => versionsHome(),
  graph: () => graph.close(),
  peek: () => closePeek(),
  modal: () => $('modal-cancel').click(),
  todos: () => closeTodos(),
  tidy: () => closeTidy(),
  capture: () => closeCapture(),
  lightbox: () => closeLightbox(),
  when: () => whenOpen?.(null),
  cal: () => closeCalendar(),
  keys: () => closeKeySheet(),
  select: () => { picked.clear(); paintSel(); },
  find: () => { closeFind(false); document.activeElement?.blur(); },
  view: () => closeView(),
  mcal: () => closeMiniCal(),
  menu: () => { closeCtx(); ipDone?.(); },
  link: ({ from }) => store.notes.get(from) && !store.notes.get(from).deleted && openNote(from),
};
const menuGuard = () => { if (isMobile() && !layers.length) layerPush('menu'); };
const menuUnguard = () => { if (layers.at(-1)?.layer === 'menu') layerPop('menu'); };
const REOPEN = {
  note: () => toggleSide(false),
  side: () => toggleSide(true),
  pagelist: a => {
    if (!a) return;
    el.q.value = state.query = a.q;
    state.tags = new Set(a.tags);
    setScope(a.scope);
  },
  rail: () => toggleRail(true),
  sheet: () => openSheet(),
  palette: () => openPalette(),
  settings: () => openSettings(),
  'set-pane': pane => openSettings(pane),
  history: id => openHistory(id),
  todos: () => openTodos(),
  tidy: () => openTidy(),
  cal: () => openCalendar(),
  keys: () => openKeySheet(),
  graph: () => openGraph(),
  peek: id => openPeek(id),
  link: ({ to }) => to ? store.notes.get(to) && openNote(to) : toggleSide(true),
};

function layerPush(layer, arg) {
  if (layer !== 'link' && layers.some(l => l.layer === layer)) return;
  layers.push({ layer, arg });
  if (reopening) return;
  const st = { sid: SID, n: layers.length, layer, arg };
  if (pending) queued.push(st);
  else nav.pushState(st, '');
}

function layerSet(layer, arg) {
  const top = layers[layers.length - 1];
  if (top?.layer !== layer) return layerPush(layer, arg);
  top.arg = arg;
  const st = { sid: SID, n: layers.length, layer, arg };
  if (queued.length) queued[queued.length - 1] = st;
  else if (!popping && !pending) nav.replaceState(st, '');
}

function layerPop(layer) {
  const i = layers.findLastIndex(l => l.layer === layer);
  if (i < 0) return;
  const k = layers.length - i;
  layers.length = i;
  if (popping) return;
  const q = Math.min(k, queued.length);
  queued.length -= q;
  if (k === q) return;
  pending++;
  nav.go(q - k);
}

addEventListener('popstate', e => {
  if (pending) {
    if (!--pending) for (const st of queued.splice(0)) nav.pushState(st, '');
    return;
  }
  const s = e.state;
  if (s?.sid && s.sid !== SID) return nav.back();
  const n = s?.sid === SID ? s.n : 0;
  if ((!el.ctx.hidden || ipDone) && n < layers.length && layers.at(-1).layer !== 'menu') {
    closeCtx();
    ipDone?.();
    const top = layers[layers.length - 1];
    return nav.pushState({ sid: SID, n: layers.length, layer: top.layer, arg: top.arg }, '');
  }
  popping = true;
  try {
    closeCtx();
    pick.close();
    for (const l of layers.splice(n).reverse()) CLOSE[l.layer]?.(l.arg);
    if (s && layers.length === n - 1) {
      reopening = true;
      try { REOPEN[s.layer]?.(s.arg); } finally { reopening = false; }
    }
  } finally { popping = false; }
});
const settled = fn => pending ? addEventListener('popstate', function wait() { if (pending) return; removeEventListener('popstate', wait); fn(); }) : fn();

addEventListener('click', e => { if (e.target.closest?.('a[href="#"]')) e.preventDefault(); }, true);

// iOS only raises the keyboard for a focus made inside the tap itself. Over Tasks, Settings or Calendar the new note opens
// a moment later (their history entries go first), so a throwaway field takes the focus now and the editor takes it over.
function holdKeyboard() {
  if (!docked()) return;
  const f = Object.assign(document.createElement('input'), { className: 'kb-hold', tabIndex: -1 });
  f.setAttribute('aria-hidden', 'true');
  document.body.append(f);
  f.focus({ preventScroll: true });
  setTimeout(() => f.remove(), 1200);
}

function bindPhone() {
  el.mnav.onclick = e => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (!m) return;
    const over = !el.settings.hidden || !el.todos.hidden || !el.sheet.hidden || !$('cal').hidden || !$('tidy').hidden;
    if (m === 'new' && over) holdKeyboard();
    closeSheet();
    closeCalendar();
    closeTidy();
    if (m !== 'settings' && !el.settings.hidden) closeSettings();
    if (m !== 'due') closeTodos();
    settled(() => {
      if (m === 'notes') {
        if (state.side && !over && document.activeElement !== el.q) return atHome() ? (treeHome() ? $('nav') : el.list).scrollTo({ top: 0, behavior: 'smooth' }) : toTree();
        toggleSide(true);
        if (document.activeElement === el.q) el.q.blur();
      }
      else if (m === 'home') { goHome(); state.side ? toggleSide(false) : paintMnav(); }
      else if (m === 'due') el.todos.hidden ? openTodos() : closeTodos();
      else if (m === 'new') onCommand('new');
      else if (m === 'settings') el.settings.hidden || isPhone() && !el.settings.classList.contains('home') ? openSettings() : closeSettings();
    });
  };
  $('m-title').onclick = openSheet;
  document.querySelector('.capbar').addEventListener('click', e => {
    if (!isMobile() || e.target.closest('button, a, input, #m-title, .tab')) return;
    (state.side ? el.list : el.panes).scrollTo({ top: 0, behavior: 'smooth' });
  });
  el.sheet.firstElementChild.onclick = closeSheet;
  el.tsList.onclick = e => {
    const row = e.target.closest('.ts-row');
    if (!row) return;
    if (e.target.closest('[data-close]')) closeTab(row.dataset.id);
    else if (e.target.closest('[data-more]')) rowMenu(row);
    else { closeSheet(); openNote(row.dataset.id); }
  };
  $('ts-all').onclick = () => { closeTabs([...state.tabs]); closeSheet(); };
  $('ts-new').onclick = () => { closeSheet(); onCommand('new'); };
  el.scrim.onclick = () => {
    if (state.side) toggleSide(false);
    if (state.rail) toggleRail(false);
  };
  bindGestures();
  bindHover();
}

function bindHover() {
  if (!matchMedia('(hover: hover)').matches) return;
  const card = document.createElement('div');
  card.className = 'hovercard';
  card.hidden = true;
  card.innerHTML = '<div class="hc-head"><b></b><span></span></div><div class="hc-body doc"></div>';
  document.body.append(card);
  let showT = 0, hideT = 0, at = null;
  const hide = () => { clearTimeout(showT); clearTimeout(hideT); card.hidden = true; at = null; };
  const target = a => a.matches('a.wikilink') ? store.byTitle(a.dataset.link) : store.notes.get(a.dataset.id) || (a.dataset.link && store.byTitle(a.dataset.link));
  const show = a => {
    const n = target(a);
    if (!n || n.deleted || !a.isConnected) return;
    at = n.id;
    card.querySelector('b').textContent = n.title;
    card.querySelector('span').textContent = [n.folder, 'edited ' + ago(n.updated)].filter(Boolean).join(', ');
    const body = n.body.replace(/^\s*#{1,6}[^\n]*\n*/, '').slice(0, 2500);
    card.querySelector('.hc-body').innerHTML = body.trim() ? render(body) : '<p class="hc-none">Empty note</p>';
    card.hidden = false;
    const r = a.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    const below = innerHeight - r.bottom > h + 12 || r.top < h + 12;
    card.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    card.style.top = (below ? r.bottom + 6 : r.top - h - 6) + 'px';
  };
  addEventListener('mouseover', e => {
    if (card.contains(e.target)) return clearTimeout(hideT);
    const a = e.target.closest?.(':is(#live, #live2, #peek-live, #h-doc, .hc-body) a.wikilink, #rail .lk[data-link], #rail .lk[data-id]');
    if (!a) return;
    clearTimeout(hideT);
    clearTimeout(showT);
    showT = setTimeout(() => show(a), card.hidden ? 380 : 120);
  });
  addEventListener('mouseout', e => {
    const a = e.target.closest?.('a.wikilink, #rail .lk, .hovercard');
    if (!a || a.contains(e.relatedTarget)) return;
    clearTimeout(showT);
    hideT = setTimeout(hide, 220);
  });
  card.addEventListener('click', e => {
    const w = e.target.closest('a.wikilink');
    const id = w ? store.byTitle(w.dataset.link)?.id : at;
    e.preventDefault();
    hide();
    if (id) openNote(id);
  });
  for (const ev of ['mousedown', 'keydown', 'wheel']) addEventListener(ev, e => !card.contains(e.target) && !card.hidden && hide(), { capture: true, passive: true });
}

let rec = null;

function toggleDictation() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('Dictation isn’t available here');
  if (rec) return rec.stop();
  if (!loaded) return toast('Open a note to dictate into');
  if (isLocked(loaded) || state.reading) return toast(state.reading ? 'Leave reading view to dictate' : 'This note is locked');
  const into = loaded;
  rec = new SR();
  rec.lang = state.spellLang || navigator.language || 'en-US';
  rec.continuous = true;
  rec.interimResults = false;
  rec.onresult = e => {
    if (loaded !== into) return rec?.stop();
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) {
      const t = e.results[i][0].transcript.trim();
      if (!t) continue;
      if (state.mode === 'live') { if (!live.hasCaret()) live.focus(true); const p = live.charBefore(); live.insert((p && p.trim() ? ' ' : '') + t + ' '); }
      else { const p = el.editor.value[el.editor.selectionStart - 1]; el.editor.setRangeText((p && p.trim() ? ' ' : '') + t + ' ', el.editor.selectionStart, el.editor.selectionEnd, 'end'); onInput(); }
    }
  };
  rec.onerror = e => { if (!['aborted', 'no-speech'].includes(e.error)) toast(e.error === 'not-allowed' ? 'Allow the microphone to dictate' : 'Dictation stopped: ' + e.error); };
  rec.onend = () => { rec = null; toast('Dictation stopped', 2000); };
  rec.start();
  toast('Listening…', 120000, { label: 'Stop', run: () => rec?.stop() });
}

async function shareNote(id) {
  if (id === loaded) commit();
  const n = store.notes.get(id);
  if (!n) return;
  try { await navigator.share({ title: n.title, text: n.body }); }
  catch (e) { if (e?.name !== 'AbortError') { await navigator.clipboard?.writeText(n.body); toast('Copied the note instead'); } }
}

function swipeAct(id, dx) {
  const n = store.notes.get(id);
  if (!n) return null;
  if (n.deleted) return dx > 0 ? ['Restore', () => { store.restore(id); refreshList(); toast('Restored', 6000, { label: 'Open', run: () => openNote(id) }); }, 'green'] : null;
  if (dx > 0) return [n.pinned ? 'Unpin' : 'Pin', () => { store.update(id, { pinned: !n.pinned }, { keep: true }); refreshList(); if (id === state.active) loadActive(); toast(n.pinned ? 'Pinned' : 'Unpinned'); }, 'blue'];
  return store.meta(n).archived ? ['Unarchive', () => archive([id], false), 'gray'] : ['Trash', () => onCommand('delete-many', [id]), 'red'];
}

function bindGestures() {
  // What scrolls in the sidebar: a phone's tree scrolls as one page, a tablet's only between its fixed ends.
  const EDGE = 26, home = () => !treeHome() ? el.list : isPhone() ? $('nav') : $('nav').querySelector('.nav-scroll');
  let g = null, hold = 0, held = 0, from = null;
  const stopHold = () => { clearTimeout(hold); hold = 0; };
  const reset = () => {
    if (g?.kind === 'lrow') g.row.classList.remove('drag'), g.row.style.transform = g.base, $('swipe-bg').hidden = true;
    else if (g?.row) g.row.classList.remove('drag'), g.row.style.transform = '', delete g.row.parentNode.dataset.swipe, g.row.parentNode.classList.remove('go');
    if (g?.kind === 'sheet') el.sheet.lastElementChild.classList.remove('drag'), el.sheet.lastElementChild.style.transform = '';
    if (g?.kind === 'menu') g.menu.style.translate = '', g.menu.classList.remove('drag');
    if (g?.pull) g.pull.style.transform = '', $('pullpal').hidden = true, $('pullpal').classList.remove('go');
    g = null;
  };
  addEventListener('click', e => {
    if (Date.now() - held > 700) return;
    held = 0;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('touchstart', e => {
    held = 0;
    reset();
    stopHold();
    if (e.touches.length !== 1) return;
    const t = e.touches[0], target = e.target;
    from = { x: t.clientX, y: t.clientY };
    const dir = target.closest('#nav [data-folder]')?.dataset.folder;
    if (dir && dir !== '/') hold = setTimeout(() => {
      hold = 0;
      held = Date.now();
      navigator.vibrate?.(10);
      if (el.ctx.hidden) dirMenu(t.clientX, t.clientY, dir);
    }, 480);
    const pressed = target.closest('#list .row, .ts-row, .nt[data-note]'), pid = pressed && (pressed.dataset.id ?? pressed.dataset.note);
    if (pressed && !target.closest('[data-close], [data-more]')) hold = setTimeout(() => {
      hold = 0;
      reset();
      held = Date.now();
      if (picked.size && pressed.matches('#list .row, .nt')) {
        const id = pid;
        picked.has(id) ? picked.delete(id) : picked.add(id);
        anchor = id;
        navigator.vibrate?.(10);
        return paintSel();
      }
      navigator.vibrate?.(10);
      if (el.ctx.hidden) openCtx(t.clientX, t.clientY, pid, pressed.classList.contains('ts-row') ? 'tab' : 'list');
    }, 480);
    const row = target.closest('.ts-row'), lrow = !picked.size && target.closest('#list .row');
    if (lrow) { g = { kind: 'lrow', row: lrow, id: lrow.dataset.id, base: lrow.style.transform, target, x: t.clientX, y: t.clientY, dx: 0, dy: 0, axis: '', at: Date.now() }; return; }
    const low = target.closest('.ctxmenu.low');
    if (low) { g = { kind: 'menu', menu: low, top: low.scrollTop <= 0, target, x: t.clientX, y: t.clientY, dx: 0, dy: 0, axis: '', at: Date.now() }; return; }
    const kind = row && !target.closest('[data-close], [data-more]') ? 'row'
      : target.closest('.sheet-head, .sheet-grab') ? 'sheet'
      : isMobile() && !target.closest('.overlay, .sheet, .vault-dlg, .lockscreen, input, textarea') ? 'nav' : null;
    if (kind) g = { kind, row, target, x: t.clientX, y: t.clientY, dx: 0, dy: 0, axis: '', at: Date.now() };
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (e.touches.length !== 1) { stopHold(); return reset(); }
    const t = e.touches[0];
    if (hold && from && Math.hypot(t.clientX - from.x, t.clientY - from.y) > 8) stopHold();
    if (!g) return;
    g.dx = t.clientX - g.x;
    g.dy = t.clientY - g.y;
    if (!g.axis && Math.hypot(g.dx, g.dy) > 8) g.axis = Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y';
    if ((g.kind === 'lrow' || g.kind === 'nav') && g.axis === 'y' && g.dy > 0 && isMobile() && (state.side
      ? (el.side.contains(g.target) || g.target.closest('.capbar')) && home().offsetParent && home().scrollTop <= 0
      : g.target.closest('.capbar') || (g.target.closest('#panes') && el.panes.scrollTop <= 0))) {
      g.pull = state.side ? home() : el.panes;
      g.pull.style.transform = `translateY(${Math.min(60, g.dy * .4)}px)`;
      const pp = $('pullpal');
      pp.hidden = false;
      pp.classList.toggle('go', g.dy > 100);
    } else if (g.kind === 'lrow' && g.axis === 'x') {
      const r = g.row.getBoundingClientRect(), bg = $('swipe-bg'), act = swipeAct(g.row.dataset.id, g.dx);
      g.row.classList.add('drag');
      g.row.style.transform = `${g.base} translateX(${Math.max(-r.width * .7, Math.min(r.width * .7, g.dx))}px)`;
      Object.assign(bg.style, { transform: g.base, left: g.row.offsetLeft + 'px', width: r.width + 'px', height: r.height + 'px' });
      bg.hidden = !act;
      if (act) {
        bg.dataset.side = g.dx > 0 ? 'right' : 'left';
        bg.dataset.tone = act[2];
        bg.textContent = act[0];
        bg.classList.toggle('go', Math.abs(g.dx) > 90);
      }
    } else if (g.kind === 'row' && g.axis === 'x') {
      g.row.classList.add('drag');
      g.row.style.transform = `translateX(${g.dx > 0 ? g.dx : Math.max(-96, g.dx * .8)}px)`;
      const slot = g.row.parentNode;
      slot.dataset.swipe = g.dx > 0 ? 'close' : 'more';
      slot.classList.toggle('go', g.dx > 90 || g.dx < -60);
    } else if (g.kind === 'menu' && g.axis === 'y' && g.top) {
      g.menu.classList.add('drag');
      g.menu.style.translate = `0 ${Math.max(0, g.dy)}px`;
    } else if (g.kind === 'sheet' && g.axis === 'y') {
      el.sheet.lastElementChild.classList.add('drag');
      el.sheet.lastElementChild.style.transform = `translateY(${Math.max(0, g.dy)}px)`;
    }
  }, { passive: true });
  const end = () => {
    stopHold();
    if (!g) return;
    const { kind, row, id, target, x, dx, dy, axis, menu, top, at } = g, fast = Date.now() - at < 700, base = g.base, pull = g.pull;
    g = null;
    if (kind === 'menu') {
      menu.classList.remove('drag');
      menu.style.translate = '';
      if (!top || axis !== 'y' || dy < 8) return;
      held = Date.now();
      if (dy > 80 || (dy > 30 && Date.now() - at < 250)) { closeCtx(); guardTap(); }
      return;
    }
    if (pull) {
      pull.style.transform = '';
      $('pullpal').hidden = true;
      $('pullpal').classList.remove('go');
      if (dy > 100) { held = Date.now(); navigator.vibrate?.(10); openPalette(); }
      return;
    }
    if (kind === 'lrow') {
      $('swipe-bg').hidden = true;
      row.classList.remove('drag');
      row.style.transform = base;
      if (axis !== 'x') return;
      held = Date.now();
      const act = Math.abs(dx) > 90 && swipeAct(id, dx);
      if (act) { navigator.vibrate?.(12); act[1](); }
      return;
    }
    if (kind === 'row') {
      row.classList.remove('drag');
      if (axis === 'x' && dx > 90) {
        row.style.transform = 'translateX(110%)';
        row.parentNode.classList.add('gone');
        return setTimeout(() => closeTab(row.dataset.id), 180);
      }
      row.style.transform = '';
      delete row.parentNode.dataset.swipe;
      row.parentNode.classList.remove('go');
      if (axis === 'x' && dx < -60) rowMenu(row);
      return;
    }
    if (kind === 'sheet') {
      const card = el.sheet.lastElementChild;
      card.classList.remove('drag');
      if (axis === 'y' && dy > 90) return closeSheet();
      card.classList.add('back');
      card.style.transform = '';
      return setTimeout(() => card.classList.remove('back'), 220);
    }
    if (axis !== 'x' || Math.abs(dx) < 60 || !fast || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    const inDrawer = target.closest('#sidebar, #rail, #scrim');
    if (state.side && dx < 0 && inDrawer) return toggleSide(false);
    if (state.rail && dx > 0 && inDrawer) return toggleRail(false);
    if (state.side || state.rail || !el.sheet.hidden) return;
    if (x < EDGE && dx > 0) return toggleSide(true);
    if (x > innerWidth - EDGE && dx < 0) return toggleRail(true);
    if (target.closest('.capbar, .mnav') && state.tabs.length > 1) {
      cycleTab(dx < 0 ? 1 : -1);
      el.main.animate([{ transform: `translateX(${dx < 0 ? 28 : -28}px)`, opacity: .3 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'ease-out' });
    }
  };
  addEventListener('touchend', end, { passive: true });
  for (const t of [el.list, $('nav'), el.panes, el.ctx, document.querySelector('.capbar')]) t.addEventListener('touchmove', e => { if ((g?.pull || (g?.kind === 'menu' && g.top && g.dy > 0)) && e.cancelable) e.preventDefault(); }, { passive: false });
  addEventListener('touchcancel', () => { stopHold(); reset(); }, { passive: true });
}

const closed = [];

function reopenTab() {
  while (closed.length) {
    const id = closed.pop();
    const n = store.notes.get(id);
    if (n && !n.deleted && !state.tabs.includes(id)) return openNote(id, { focus: true });
  }
  toast('No closed tabs to reopen');
}

function cycleTab(d) {
  if (state.tabs.length < 2) return;
  const i = state.tabs.indexOf(state.active);
  openNote(state.tabs[(i + d + state.tabs.length) % state.tabs.length]);
}

function closeTabs(ids) {
  ids = ids.filter(id => !state.ptabs.includes(id));
  commit();
  if (split && ids.includes(split.id)) closeSplit();
  for (const id of ids) {
    closed.push(id);
    discard(id);
  }
  state.tabs = state.tabs.filter(t => !ids.includes(t));
  if (!state.tabs.includes(state.active)) state.active = state.tabs[state.tabs.length - 1] || null;
  paintTabs();
  loadActive();
  refreshList();
  saveUI();
}

function openTabList() {
  const r = ($('tabs-end').querySelector('[data-list]') || el.tabs).getBoundingClientRect();
  openMenu(r.right - 260, r.bottom + 6, [
    ...state.tabs.map(id => store.notes.get(id)).filter(Boolean).map(n => [(n.id === state.active ? '● ' : '') + n.title, 'note', () => openNote(n.id, { focus: true })]),
    null,
    state.tabs.length > 1 && ['Close other tabs', 'x', () => closeTabs(state.tabs.filter(t => t !== state.active))],
    ['Close all tabs', 'x', () => closeTabs([...state.tabs]), 1],
  ]);
}

let split = null;

export function openSplit(id = state.tabs.find(t => t !== state.active), dir = state.split?.dir || 'side') {
  const n = store.notes.get(id);
  if (!n || n.deleted || id === loaded) return toast('Open a second tab to split with');
  commitSplit();
  split = { id, src: n.body, base: n.body, timer: 0 };
  state.split = { id, dir };
  el.canvas.classList.add('split');
  el.canvas.classList.toggle('stack', dir === 'stack');
  el.panes2.hidden = false;
  if (!state.tabs.includes(id)) state.tabs.push(id);
  loadSplit();
  paintTabs();
  saveUI();
}

export function closeSplit() {
  commitSplit();
  split = null;
  state.split = null;
  el.canvas.classList.remove('split', 'stack');
  el.panes2.hidden = true;
  paintTabs();
  saveUI();
}

export const toggleSplit = () => split ? closeSplit() : openSplit();

export function restoreSplit() {
  if (state.split && store.notes.get(state.split.id) && state.split.id !== loaded) openSplit(state.split.id, state.split.dir);
  else if (state.split) { state.split = null; saveUI(); }
}

function flipSplit() {
  if (!split) return;
  state.split.dir = state.split.dir === 'stack' ? 'side' : 'stack';
  el.canvas.classList.toggle('stack', state.split.dir === 'stack');
  saveUI();
}

function loadSplit() {
  const n = store.notes.get(split.id);
  const same = paneHist.get(el.live2)?.id === split.id;
  if (!same) paneHist.set(el.live2, { id: split.id, undo: [], redo: [], timer: 0 });
  split.src = split.base = n.body;
  $('split-title').textContent = n.title;
  live.setSource(n.body, el.live2, same);
  el.live2.style.setProperty('--meta', JSON.stringify('Edited ' + edited(n.updated)));
  untitled(el.live2, n);
}

function commitSplit() {
  if (!split) return;
  clearTimeout(split.timer);
  split.timer = 0;
  const n = store.notes.get(split.id);
  if (!n || split.src === split.base || split.src === n.body) return;
  split.base = split.src;
  store.update(n.id, { body: split.src }, { silent: true });
  $('split-title').textContent = n.title;
  paintTabs();
  refreshList();
}

const escapeHtml = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const escapeAttr = s => escapeHtml(s).replace(/"/g, '&quot;');

let jumps = [], ahead = [], jumping = false;
const spot = () => loaded && store.notes.get(loaded) && { id: loaded, top: el.panes.scrollTop, line: state.mode === 'live' ? live.lineAt(el.panes.getBoundingClientRect().top + 12) : -1 };

function markJump() {
  const s = !jumping && spot();
  if (!s) return;
  const last = jumps.at(-1);
  if (last && last.id === s.id && Math.abs(last.top - s.top) < 60) return;
  jumps.push(s);
  if (jumps.length > 80) jumps.shift();
  ahead = [];
}

function jumpBack(dir) {
  const from = dir < 0 ? jumps : ahead, to = dir < 0 ? ahead : jumps;
  let s = from.pop();
  const gone = s => { const n = store.notes.get(s.id); return !n?.body || n.deleted; };
  while (s && gone(s)) s = from.pop();
  if (!s) return toast(dir < 0 ? 'Nothing to go back to' : 'Nothing to go forward to', 1500);
  const now = spot();
  if (now) to.push(now);
  const go = () => {
    el.panes.scrollTop = s.top;
    if (s.line >= 0 && state.mode === 'live') live.placeLine(s.line);
  };
  if (s.id === loaded) return go();
  jumping = true;
  openNote(s.id);
  jumping = false;
  setTimeout(go, 30);
}

let seen = {};
export function openNote(id, { focus = false, replace = false, browse = false } = {}) {
  if (!store.notes.get(id)) return;
  leavePages();
  if (id !== loaded) markJump();
  commit();
  if (browse && state.reuse && seen.id === state.active && store.notes.get(state.active)?.rev === seen.rev) replace = true;
  const swap = split?.id === id ? loaded : null, was = state.active, slot = state.tabs.indexOf(was);
  if (loaded && loaded !== id && !swap) discard(loaded);
  if (!state.tabs.includes(id)) {
    const i = state.tabs.indexOf(state.active);
    if (was && slot > -1 && !state.tabs.includes(was)) state.tabs.splice(Math.min(slot, state.tabs.length), 0, id);
    else if (replace && i > -1 && !state.ptabs.includes(state.active)) state.tabs[i] = id; else state.tabs.push(id);
  }
  while (state.tabs.length > 40) {
    const j = state.tabs.findIndex(t => t !== id && !state.ptabs.includes(t));
    if (j < 0) break;
    state.tabs.splice(j, 1);
  }
  state.active = id;
  markRecent(id);
  setFresh(id, false);
  if (split?.id === id) swap ? (split.id = state.split.id = swap, loadSplit()) : closeSplit();
  paintTabs();
  loadActive();
  if (seen.id !== id) seen = { id, rev: store.notes.get(id).rev };
  cursor = id;
  for (const r of el.rows.children) { r.classList.toggle('sel', r.dataset.id === id); r.classList.toggle('kb', r.dataset.id === id); }
  revealNote(id);
  saveUI();
  closeSheet();
  if (isMobile()) { toggleSide(false); if (state.rail) toggleRail(false); }
  if (focus) state.mode === 'live' ? live.focus(false) : el.editor.focus();
}

export function reviewConflict(id) {
  if (!store.notes.get(id)) return;
  openNote(id);
  const line = store.notes.get(id).body.split('\n').findIndex(l => marker(l)?.role === 'start');
  if (line < 0) return;
  if (state.mode === 'live') return el.live.querySelector('[data-k=conf]')?.scrollIntoView({ block: 'center' });
  const pos = el.editor.value.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0);
  el.editor.focus();
  el.editor.setSelectionRange(pos, pos);
}

export function reload() {
  loadActive();
  if (split) loadSplit();
}

export function focusEnd() {
  if (state.mode === 'live') return live.focus(true);
  el.editor.focus();
  el.editor.setSelectionRange(el.editor.value.length, el.editor.value.length);
}

export function closeTab(id) {
  const i = state.tabs.indexOf(id);
  if (i < 0) return;
  state.ptabs = state.ptabs.filter(t => t !== id);
  commit();
  if (split?.id === id) closeSplit();
  closed.push(id);
  state.tabs.splice(i, 1);
  discard(id);
  if (state.active === id) state.active = state.tabs[Math.min(i, state.tabs.length - 1)] || null;
  paintTabs();
  loadActive();
  refreshList();
  saveUI();
}

function togglePinTab(id) {
  state.ptabs = state.ptabs.includes(id) ? state.ptabs.filter(t => t !== id) : [...state.ptabs, id];
  state.tabs = [...state.ptabs, ...state.tabs.filter(t => !state.ptabs.includes(t))];
  paintTabs();
  saveUI();
}

const ICONS = '📝 📓 📒 📚 📖 ✏️ 💡 🧠 ✅ 📌 📎 🗂️ 📁 🗓️ ⏰ 🎯 🚀 ⭐ 🔥 ✨ 💎 🏆 💼 💰 📈 📊 🛒 🍳 ☕ 🍎 💪 🧘 🏃 ❤️ 😊 🌱 🌍 ✈️ 🏠 🎵 🎬 🎮 🎨 📷 🐶 🐱 🌙 ☀️ 🌈 🔒 🔑 🛠️ 💻 📱 🎓 🧪 🎁 🎉 💬 🙏'.split(' ');
let ipDone = null;
function iconPicker(x, y, id) {
  closeCtx();
  ipDone?.();
  const n = store.notes.get(id);
  if (!n) return;
  const m = Object.assign(document.createElement('div'), { className: 'ipick' });
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-label', 'Note icon');
  m.innerHTML = '<div class="ip-grid">' + ICONS.map(e => `<button data-ic="${e}"${e === n.icon ? ' class="on"' : ''}>${e}</button>`).join('') + '</div>' + (n.icon ? '<button class="ip-none" data-ic="">Remove icon</button>' : '');
  const low = isPhone();
  m.classList.toggle('low', low);
  document.body.appendChild(m);
  const r = m.getBoundingClientRect(), vv = visualViewport, vt = vv?.offsetTop || 0, vh = vv?.height || innerHeight;
  m.style.left = (low ? 0 : Math.max(8, Math.min(x, innerWidth - r.width - 8))) + 'px';
  m.style.top = (low ? vt + vh - r.height : Math.max(vt + 8, Math.min(y, vt + vh - r.height - 8))) + 'px';
  const out = e => !m.contains(e.target) && done();
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
  const done = ipDone = () => { ipDone = null; m.remove(); removeEventListener('pointerdown', out, true); removeEventListener('keydown', esc, true); menuUnguard(); };
  menuGuard();
  addEventListener('pointerdown', out, true);
  addEventListener('keydown', esc, true);
  m.onclick = e => { const b = e.target.closest('[data-ic]'); if (b) { done(); setIcon(id, b.dataset.ic); } };
}

function setIcon(id, icon) {
  if (!lockedOut([id]).length) return;
  commit();
  const n = store.notes.get(id);
  if (!n) return;
  const lines = n.body.split('\n'), i = lines.findIndex(l => l.trim() && !/^#{1,6}\s*$/.test(l) && !l.startsWith('==⇅ '));
  if (i < 0) { if (!icon) return; lines.splice(0, lines.length, `# ${icon} `); }
  else lines[i] = lines[i].replace(/^(\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)?)(.*)$/, (_, p, t) => p + (icon ? icon + ' ' : '') + t.replace(store.ICON_RE, ''));
  store.update(id, { body: lines.join('\n') });
  if (id === loaded || id === split?.id) reload();
  paintTabs();
  refreshList();
}

export function goHome() {
  leavePages();
  markJump();
  commit();
  if (state.active) discard(state.active);
  homeLeft = store.notes.has(state.active) ? state.active : homeLeft;
  state.active = null;
  // Read the scroll position before anything repaints and draw Home last, or the browser lays the page out three times.
  saveSpot();
  loaded = null;
  paintTabs();
  refreshList();
  loadActive();
  el.blank.scrollTop = 0;
  saveUI();
}

const listed = () => treeHome() ? [...new Set([...document.querySelectorAll(`${shut.has('pinned') ? '' : '#nav-pinned [data-in], '}#nav-folders [data-note]`)].map(r => r.dataset.note))] : items.filter(x => x.id).map(x => x.id);
export const nextInList = id => { const ids = listed(), i = ids.indexOf(id); return i < 0 ? null : ids[i + 1] ?? ids[i - 1] ?? null; };
export function afterTrash(next) {
  if (isPhone()) return !state.side && toggleSide(true);
  const n = store.notes.get(next);
  if (!state.active && n && !n.deleted) openNote(next);
}

let homeLeft = null;
function leaveHome() {
  if (state.active || isMobile()) return;
  const ids = items.filter(x => x.id).map(x => x.id);
  const id = ids.includes(homeLeft) ? homeLeft : ids[0];
  if (id) openNote(id);
}

export function paintSpace() {
  const s = spaces.current();
  const b = $('nv-ws');
  b.hidden = !s;
  if (!s) return;
  b.style.setProperty('--ws', hexOf(s.accent));
  b.querySelector('span').textContent = s.name;
  b.querySelector('b').textContent = s.name.trim()[0]?.toUpperCase() || '·';
  b.title = `${s.name} workspace${s.root ? ` · folder “${s.root}”` : ' · everything outside other workspaces'}`;
}

const wsRect = () => $('nv-ws').getBoundingClientRect();

export function switchSpace(id) {
  const from = spaces.current();
  if (!from || from.id === id || !spaces.list().some(s => s.id === id)) return;
  commit();
  if (state.active) discard(state.active);
  spaces.keep(from.id, { tabs: state.tabs, ptabs: state.ptabs, active: state.active });
  spaces.use(id);
  repaintSpace(spaces.session(id) || {});
  toast(`Switched to ${spaces.current().name}`);
}

function applySpaces(v) {
  const ok = s => s && typeof s.id === 'string' && /^[\w-]{1,32}$/.test(s.id) && typeof s.name === 'string' && typeof s.root === 'string';
  const seen = new Set(), list = [].concat(v?.list || []).filter(ok).map(s => ({ id: s.id, name: s.name.trim().slice(0, 60) || 'Workspace', root: store.folderOf(s.root), accent: typeof s.accent === 'string' && window.natinoTheme.accent(s.accent) === s.accent.toLowerCase() ? s.accent.toLowerCase() : 'blue', ...s.archive === true ? { archive: true } : {} }))
    .filter(s => !/^Templates(\/|$)/.test(s.root) && !/(^|\/)\.\.?(\/|$)/.test(s.root) &&!seen.has(s.root.toLowerCase()) && !seen.has('#' + s.id) && seen.add(s.root.toLowerCase()).add('#' + s.id));
  if (list.length && !list.some(s => !s.root)) list.unshift({ id: 'personal', name: 'Personal', root: '', accent: 'vermilion' });
  const was = spaces.enabled(), from = spaces.current()?.id;
  commit();
  if (from) spaces.keep(from, { tabs: state.tabs, ptabs: state.ptabs, active: state.active });
  spaces.replace({ on: v?.on === true, list });
  for (const s of list) if (s.root && !extras.includes(s.root)) extras.push(s.root);
  saveExtras(true);
  const now = spaces.current()?.id;
  if (was !== spaces.enabled() || from !== now) repaintSpace(now && spaces.session(now) || { tabs: state.tabs, ptabs: state.ptabs, active: state.active });
  else { paintSpace(); paintNav(); refreshList(); paintSettings(); }
}

function repaintSpace(s) {
  if (s) {
    const ok = x => typeof x === 'string' && store.notes.get(x) && !store.notes.get(x).deleted && spaces.has(store.notes.get(x));
    state.tabs = [].concat(s.tabs || []).filter(ok);
    state.ptabs = [].concat(s.ptabs || []).filter(x => state.tabs.includes(x));
    state.active = state.tabs.includes(s.active) ? s.active : null;
  }
  Object.assign(state, { scope: 'all', folder: '', query: '' });
  state.tags.clear();
  picked.clear();
  el.q.value = '';
  applyTheme();
  paintSpace();
  paintTabs();
  loadActive();
  refreshList();
  paintNav();
  paintSettings();
  saveUI();
}

const NICE = ['Atlas', 'Harbor', 'Studio', 'Meadow', 'Lantern', 'Orbit', 'Compass', 'Grove', 'Summit', 'Canvas', 'Workshop', 'Basecamp', 'Nook', 'Lighthouse', 'Greenhouse', 'Northstar', 'Sketchbook', 'Driftwood', 'Signal', 'Field notes'];
export const niceName = (skip = []) => {
  const taken = new Set([...skip, ...spaces.all.map(s => s.name), ...allFolders().map(([f]) => f.split('/')[0])].map(x => x.toLowerCase()));
  const free = NICE.filter(x => !taken.has(x.toLowerCase()));
  return free[Math.floor(Math.random() * free.length)] || `Workspace ${spaces.all.length + 1}`;
};

function archiveNote() {
  const base = spaces.all.find(s => !s.root)?.name || 'your first workspace', arc = spaces.archive();
  if (!arc) return;
  store.create({ folder: arc.root, body: `# How workspaces work

Each workspace is its own place, with its own notes, tabs, tasks, tags and colour. Switch from the button at the top left, or with Ctrl+Alt+1–9.

- **${base}** holds the notes you had before, and anything that isn’t in another workspace.
- Every other workspace keeps its notes in a folder with its name. Make one from the workspace button › **New workspace…**.
- To move notes, right-click a note or a folder › **Move to workspace…**, or select several notes and pick it from **Move**.
- **${arc.name}** is where a workspace’s notes go when you remove it, each in a folder with its name. Nothing is deleted: move them back whenever you like, or delete them here.

This note is safe to delete.
` });
}

export async function setSpaces(v, name) {
  if (v === spaces.enabled()) return;
  const first = v && !spaces.all.some(s => !s.root);
  const base = !first ? '' : (typeof name === 'string' ? name : await modal({ title: 'Name your workspace', note: 'Workspaces keep, say, work and personal notes apart, each with its own tabs, tasks and colour. The notes you have now go in this one. Make more from the workspace button in the sidebar whenever you need them.', value: niceName(), placeholder: 'Personal', ok: 'Turn on' }))?.trim();
  if (first && !base) { paintSettings(); return toast('Workspaces stay off until you name one'); }
  commit();
  if (state.active) discard(state.active);
  const cur = spaces.current();
  if (cur) spaces.keep(cur.id, { tabs: state.tabs, ptabs: state.ptabs, active: state.active });
  if (first) spaces.use(spaces.base(base, state.accent).id);
  spaces.enable(v);
  repaintSpace(v && spaces.current() && spaces.session(spaces.current().id));
  if (v && spaces.ensureArchive().made) archiveNote();
  paintSettings();
  toast(v ? (first ? `Workspaces on · you’re in ${base}. Add more from the workspace button` : 'Workspaces on') : 'Workspaces off · every note shows again', 5000);
}

export async function newSpace(given) {
  const named = typeof given === 'string', baseName = (spaces.all.find(s => !s.root) || spaces.base(niceName(), state.accent)).name;
  const name = (named ? given : await modal({ title: 'New workspace', note: `A separate place with its own notes, tabs, tasks and colour. Its notes live in a folder of the same name; everything else stays in ${baseName}.`, value: niceName([baseName]), placeholder: 'Work', ok: 'Create' }))?.trim();
  if (!name) return false;
  const root = store.folderOf(name.replace(/\//g, '-'));
  if (!root || root === 'Templates' || root.toLowerCase() === spaces.ARCHIVE.toLowerCase() || name.toLowerCase() === baseName.toLowerCase() || spaces.all.some(s => s.root.toLowerCase() === root.toLowerCase())) return toast('That name is taken'), false;
  const free = Object.keys(ACCENTS).filter(a => a !== state.accent && a !== 'graphite' && !spaces.all.some(s => s.accent === a));
  const id = spaces.add(name, root, free[0] || 'blue');
  if (!extras.includes(root)) { extras.push(root); saveExtras(); }
  spaces.ensureArchive().made && archiveNote();
  named ? repaintSpace() : switchSpace(id);
  return true;
}

async function renameSpace() {
  const s = spaces.current();
  const name = (await modal({ title: 'Rename workspace', value: s.name, ok: 'Rename' }))?.trim();
  if (!name || name === s.name) return;
  const to = s.root && !s.archive ? store.folderOf(name.replace(/\//g, '-')) : s.root;
  if (to !== s.root && (!to || to === 'Templates' || to.toLowerCase() === spaces.ARCHIVE.toLowerCase() || spaces.all.some(x => x !== s && (x.root.toLowerCase() === to.toLowerCase() || x.name.toLowerCase() === name.toLowerCase())))) return toast('That name is taken');
  if (to !== s.root && to.toLowerCase() !== s.root.toLowerCase() && [...store.notes.values()].some(n => (n.folder || '') === to || (n.folder || '').startsWith(to + '/'))) return toast(`A folder called “${to}” already exists`);
  if (to !== s.root) {
    const from = s.root, under = f => f === from || f.startsWith(from + '/'), hit = [...store.notes.values()].filter(n => under(n.folder || ''));
    if (hit.length) await bulkSnapshot(`Before renaming workspace “${s.name}” to “${name}”`);
    for (const n of hit) store.update(n.id, { folder: to + n.folder.slice(from.length) }, { keep: true });
    extras = extras.map(x => under(x) ? to + x.slice(from.length) : x);
    swapPins(x => under(x) ? to + x.slice(from.length) : x);
    saveExtras();
    s.root = to;
  }
  s.name = name;
  spaces.save();
  refreshList();
  paintSpace();
  if (el.blank && !el.blank.hidden) paintHome();
}

function spaceColor() {
  const s = spaces.current(), b = wsRect();
  const own = /^#/.test(s.accent);
  openMenu(b.left, b.bottom + 4, Object.entries(ACCENTS).map(([k, [name, c]]) => [(k === s.accent ? '✓ ' : '') + name, 'dot:' + c, () => setAccent(k)])
    .concat([null, [(own ? '✓ ' : '') + 'Any colour…', 'dot:' + hexOf(s.accent), () => openSettings('theme')]]));
}

async function removeSpace() {
  const s = spaces.current(), to = spaces.all.find(x => !x.root);
  if (s.archive) return toast(`${s.name} keeps the notes of removed workspaces, so it stays`);
  if (!s.root) return toast(`${s.name} holds everything else, so it stays`);
  const mine = [...store.notes.values()].filter(x => spaces.of(x.folder) === s), n = mine.filter(x => !x.deleted).length, arc = spaces.archive() || spaces.ensureArchive().space;
  let dest = `${arc.root}/${s.root}`;
  for (let i = 2; [...store.notes.values()].some(x => x.folder === dest || x.folder.startsWith(dest + '/')) || extras.includes(dest); i++) dest = `${arc.root}/${s.root} ${i}`;
  if (!await modal({ title: `Remove the ${s.name} workspace?`, note: `Nothing is deleted. ${n ? `Its ${num(n)} note${n === 1 ? '' : 's'} move${n === 1 ? 's' : ''}` : 'Everything in it moves'} to ${arc.name}, in a folder called “${dest.slice(arc.root.length + 1)}”, subfolders and all. Delete them from there whenever you like, or move them to another workspace.`, ok: 'Remove workspace' })) return;
  if (mine.length) await bulkSnapshot(`Before removing the ${s.name} workspace`);
  if (!store.live().some(x => x.folder === arc.root || x.folder.startsWith(arc.root + '/'))) archiveNote();
  switchSpace(to.id);
  for (const x of mine) store.update(x.id, { folder: dest + x.folder.slice(s.root.length) }, { keep: true });
  extras = extras.map(x => x === s.root || x.startsWith(s.root + '/') ? dest + x.slice(s.root.length) : x);
  swapPins(x => x.startsWith(s.root + '/') ? dest + x.slice(s.root.length) : x);
  saveUI();
  if (!extras.includes(dest)) extras.push(dest);
  saveExtras();
  spaces.drop(s.id);
  applyTheme();
  paintSpace();
  refreshList();
  paintNav();
  toast(`${s.name} removed · its notes are in ${arc.name}`, 5000, { label: `Go to ${arc.name}`, run: () => { switchSpace(arc.id); openDir(dest); } });
}

function moveToSpace(ids, to) {
  ids = lockedOut(ids);
  const hit = ids.map(id => store.notes.get(id)).filter(Boolean);
  if (!hit.length) return;
  hit.forEach(n => moveToFolder([n.id], spaces.moveTo(n.folder || '', to)));
  if (hit.length) toast(`Moved to ${to.name}`, 5000, { label: `Go to ${to.name}`, run: () => { switchSpace(to.id); openNote(hit[0].id); } });
}

const under = (x, f) => x === f || x.startsWith(f + '/');

async function moveFoldersToSpace(list, to) {
  const top = list.filter(f => !list.some(g => g !== f && under(f, g)) && spaces.moveTo(f, to) && spaces.moveTo(f, to) !== f);
  if (!top.length) return;
  const hit = [...store.notes.values()].filter(n => top.some(f => under(n.folder, f)));
  if (hit.length) await bulkSnapshot(`Before moving ${top.length === 1 ? `folder “${top[0]}”` : `${top.length} folders`} to ${to.name}`);
  for (const f of top) {
    const dest = spaces.moveTo(f, to);
    for (const n of hit) if (under(n.folder, f)) store.update(n.id, { folder: dest + n.folder.slice(f.length) }, { keep: true });
    extras = extras.map(x => under(x, f) ? dest + x.slice(f.length) : x);
    swapPins(x => under(x, f) ? dest + x.slice(f.length) : x);
    if (!extras.includes(dest)) extras.push(dest);
  }
  saveExtras();
  navPick.clear();
  refreshList();
  paintNav();
  saveUI();
  const live = hit.filter(n => !n.deleted).length, first = spaces.moveTo(top[0], to);
  toast(`Moved ${top.length === 1 ? `“${top[0].split('/').pop()}”` : `${top.length} folders`} and ${num(live)} note${live === 1 ? '' : 's'} to ${to.name}`, 5000, { label: `Go to ${to.name}`, run: () => { switchSpace(to.id); openDir(first); } });
}

function pickFolderSpace(list) {
  openPicker(list.length === 1 ? `Move “${list[0].split('/').pop()}” to workspace…` : `Move ${list.length} folders to workspace…`, spaces.list().filter(s => list.some(f => spaces.of(f) !== s)).map(s => ({ dot: hexOf(s.accent), label: s.name, sub: s.root ? `Folder “${s.root}”` : 'Everything else', run: () => moveFoldersToSpace(list, s) })));
}

function pickSpace(ids) {
  openPicker(ids.length > 1 ? `Move ${num(ids.length)} notes to workspace…` : 'Move to workspace…', spaces.list().filter(s => s !== spaces.current()).map(s => ({ dot: hexOf(s.accent), label: s.name, sub: s.root ? `Folder “${s.root}”` : 'Everything else', run: () => moveToSpace(ids, s) })));
}

function spaceMenu() {
  const b = wsRect(), cur = spaces.current();
  openMenu(b.left, b.bottom + 4, [
    ...spaces.list().flatMap((s, i) => [s.archive && i ? null : false, [(s === cur ? '✓ ' : '') + s.name + (i < 9 && wsMods() ? `  ·  ${keyText(wsMods() + (i + 1))}` : ''), 'dot:' + (hexOf(s.accent)), () => switchSpace(s.id)]]),
    null,
    ['New workspace…', 'plus', newSpace],
    ['Rename workspace…', 'pencil', renameSpace],
    ['Workspace colour…', 'theme', spaceColor],
    cur.root && ['Remove workspace…', 'trash', removeSpace, 1],
  ], b.top - 4);
}

const DLS = 'npplus.days';
let days = {};
try { days = JSON.parse(localStorage.getItem(DLS)) || {}; } catch {}
const dkey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const level = v => !v ? 0 : v < 40 ? 1 : v < 150 ? 2 : v < 400 ? 3 : 4;
function activity() {
  const map = new Map(Object.entries(days));
  for (const n of store.live()) for (const t of new Set([dkey(created(n)), dkey(n.updated)])) map.set(t, (map.get(t) || 0) + 30);
  let streak = 0;
  for (let d = map.get(dkey(Date.now())) ? 0 : 1; map.get(dkey(dayStartAt(-d))); d++) streak++;
  return { map, streak };
}

const greet = h => h < 5 ? 'Still up?' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
const plainTask = s => s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b || a).replace(/(\*\*|__|~~|==|`)/g, '');
const agoLabel = t => { const c = new Date(t), d = new Date(), m = (d.getFullYear() - c.getFullYear()) * 12 + d.getMonth() - c.getMonth(), y = Math.floor(m / 12); return m >= 12 ? `${y} year${y === 1 ? '' : 's'} ago` : `${m} month${m === 1 ? '' : 's'} ago`; };
// Home's box: what Enter makes. Phones keep the plain to-do box, so there it is always a to-do.
const HOME_DEST = {
  todo: ['To-do', 'task', 'Add a to-do, like: Call mum tomorrow 5pm', 'Add a time, like tomorrow 9am, to be reminded.'],
  new: ['Note', 'note', 'Start a note…', 'Saves as a new note you can open and keep writing.'],
  today: ['Journal', 'book', 'What happened today?', 'Goes at the end of today’s journal.'],
};
const HOME_KEY = 'npplus.home-dest';
let homeTo = 'todo';
try { const v = localStorage.getItem(HOME_KEY); if (Object.hasOwn(HOME_DEST, v)) homeTo = v; } catch {}
const homeDest = () => isMobile() ? 'todo' : homeTo;
function paintDest() {
  const d = homeDest(), inp = $('hm-in');
  for (const b of el.blank.querySelectorAll('[data-dest]')) b.setAttribute('aria-pressed', b.dataset.dest === d);
  inp.placeholder = HOME_DEST[d][2];
  el.blank.querySelector('.hm-hint').textContent = HOME_DEST[d][3];
  el.blank.querySelector('.hm-send').disabled = !inp.value.trim();
  d === 'todo' ? paintWhen($('hm-when'), inp.value) : ($('hm-when').hidden = true);
}
function sendHome() {
  const text = $('hm-in').value.trim(), d = homeDest();
  if (!text) return;
  $('hm-in').value = '';
  d === 'todo' ? addTodo(text) : onCapture(d, text);
  paintHome();
  $('hm-in').focus();
}

function paintHome(rise) {
  if (el.blank.hidden) return;
  const inp = $('hm-in'), keep = inp && (inp.value || document.activeElement === inp) && { v: inp.value, focus: document.activeElement === inp, a: inp.selectionStart, b: inp.selectionEnd };
  const now = new Date(), today = dayStartAt(), tomorrow = dayStartAt(1);
  const open = dedupe(dueTasks().filter(t => !t.done && (t.at ? t.at < tomorrow : t.inbox))), cut = dayStartAt(-14);
  const tier = t => t.inbox ? 0 : t.at >= today ? 1 : t.at >= cut ? 2 : 3, mineN = open.filter(t => t.inbox).length;
  const fresh = open.filter(t => tier(t) < 3).sort((a, b) => tier(a) - tier(b) || (tier(a) === 2 ? b.at - a.at : (a.at ?? 9e15) - (b.at ?? 9e15))), due = fresh.slice(0, 8);
  const more = fresh.length - due.length, older = open.length - fresh.length, pl = n => n === 1 ? '' : 's';
  const notes = store.live().filter(n => !isTemplate(n) && !store.meta(n).todo && spaces.has(n) && !n.tags.includes('test-note'));
  const recent = [...notes].sort((a, b) => b.updated - a.updated).slice(0, 6);
  const ago = notes.filter(n => { const c = new Date(created(n)); return created(n) < today - 20 * 864e5 && c.getDate() === now.getDate(); }).slice(0, 3);
  const { map, streak } = activity(), WEEKS = isMobile() ? 20 : Math.max(20, Math.min(38, Math.floor((Math.min(840, el.blank.clientWidth - 80) - 150) / 14))), start = new Date(dayStartAt(-(WEEKS - 1) * 7 - now.getDay()));
  let heat = '', months = '';
  for (let i = 0; i < WEEKS * 7; i++) {
    const d = new Date(start); d.setDate(d.getDate() + i);
    const k = dkey(d), v = map.get(k) || 0;
    // The first column is labelled only when its month runs on for 3+ weeks: a late-July start put "Jul" and "Aug" 14px apart ("JulAug").
    if (i % 7 === 0 && (i ? d.getDate() <= 7 : new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() >= 20)) months += `<span style="left:${i / 7 * 14}px">${d.toLocaleDateString('en-US', { month: 'short' })}</span>`;
    heat += +d > today ? '<i class="fut"></i>' : `<i data-l="${level(v)}" title="${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}${days[k] ? ` · ${num(days[k])} words` : v ? ' · notes edited' : ''}"></i>`;
  }
  const row = (n, sub, fb) => `<button class="hm-note" data-id="${n.id}"><i>${n.icon || fb}</i><span>${escapeHtml(n.title)}</span><em>${escapeHtml((n.folder || '').split('/').pop())}</em><small>${sub}</small></button>`;
  const task = t => `<div class="hm-task${t.at < today ? ' late' : ''}"><input type="checkbox" data-due="${t.n.id}" data-dl="${t.line}"${alsoAttr(t)} aria-label="Done"><button data-due-open="${t.n.id}" data-dl="${t.line}"><span>${escapeHtml(plainTask(t.text))}</span><small>${t.at ? `<em>${ICON.bell}${t.at < today ? soonLabel(t.at) : clock(new Date(t.at))}</em>` : ''}<u>${escapeHtml(t.n.title)}</u></small></button></div>`;
  const week = dedupe(dueTasks().filter(t => !t.done && t.at >= tomorrow && t.at < dayStartAt(8))).sort((a, b) => a.at - b.at).slice(0, 8);
  const ahead = week.map((t, i) => {
    const d = new Date(t.at), head = i && dkey(week[i - 1].at) === dkey(t.at) ? '' : `<div class="hm-day">${t.at < dayStartAt(2) ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'long' })}<span>${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span></div>`;
    return head + task(t);
  }).join('');
  const dt = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), jn = notes.find(n => store.isDaily(n) && n.title === dt);
  el.blank.innerHTML = `<div class="home-in${rise ? ' rise' : ''}">
    <h1 class="hm-hi">${greet(now.getHours())}</h1>
    <p class="hm-date">${now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}${spaces.on() ? ` in <b class="hm-ws">${escapeHtml(spaces.current().name)}</b>` : ''}</p>
    <form class="hm-cap">
      <div class="hm-line">${ICON.plus}<input id="hm-in" autocomplete="off" enterkeyhint="done" aria-label="Add from Home"><kbd>Enter</kbd></div>
      <div class="hm-foot"><div class="hm-dest" role="group" aria-label="Save as">${Object.entries(HOME_DEST).map(([k, [name, icon]]) => `<button type="button" data-dest="${k}">${ICON[icon]}${name}</button>`).join('')}</div><span id="hm-when" class="td-when" hidden></span><button class="hm-send" aria-label="Save" title="Save (Enter)">${ICON.above}</button></div>
    </form>
    <p class="hm-hint"></p>
    <div class="hm-grid">
      <div class="hm-col">
        <section class="hm-card hm-due"><h3>Today${mineN ? `<i>${mineN}</i>` : ''}<button class="linkbtn" data-h="tasks">All tasks</button></h3>${due.length ? due.map(task).join('') : '<p class="hm-empty">Nothing due today.</p>'}${more || older ? `<button class="hm-more linkbtn" data-h="tasks">${[more && `${num(more)} more`, older && `${num(older)} older to-do${pl(older)}`].filter(Boolean).join(' and ')} in Tasks</button>` : ''}</section>
        ${ahead ? `<section class="hm-card hm-ahead"><h3>Coming up<span class="hm-mute">Next 7 days</span></h3>${ahead}</section>` : ''}
      </div>
      <div class="hm-col">
        <section class="hm-card hm-recent"><h3>Jump back in<button class="linkbtn" data-h="all">All notes</button></h3>${recent.map(n => row(n, fmt(n.updated), ICON.note)).join('') || '<p class="hm-empty">Your notes show up here.</p>'}</section>
        <section class="hm-card hm-journal"><h3>Today’s journal</h3><div class="hm-jr"><span class="hm-jic">${ICON.book}</span><div><b>${escapeHtml(now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }))}</b><span>${jn ? `${num(countWords(jn.body))} words so far` : 'Not started yet'}</span></div><button class="btn sm pri" data-h="today">${jn ? 'Open' : 'Start writing'}</button></div></section>
        ${ago.length ? `<section class="hm-card hm-ago"><h3>On this day</h3>${ago.map(n => row(n, agoLabel(created(n)), ICON.note)).join('')}</section>` : ''}
      </div>
      <section class="hm-card hm-streak"><h3>Writing</h3><div class="hm-stats"><div class="hm-big"><b>${num(streak)}</b><span>day${streak === 1 ? '' : 's'} in a row</span></div><div class="hm-big"><b>${num(days[dkey(Date.now())] || 0)}</b><span>words today</span></div></div><div class="hm-hm"><div class="hm-months" aria-hidden="true">${months}</div><div class="hm-heat">${heat}</div><div class="hm-legend" aria-hidden="true">Less<i></i><i data-l="1"></i><i data-l="2"></i><i data-l="3"></i><i data-l="4"></i>More</div></div></section>
    </div>
  </div>`;
  const box = $('hm-in');
  if (keep) box.value = keep.v;
  paintDest();
  if (!keep) return;
  if (keep.focus) { box.focus({ preventScroll: true }); box.setSelectionRange(keep.a, keep.b); }
}

const stubs = new Map();
function discard(id) {
  const n = store.notes.get(id);
  if (!n || n.deleted || stubs.get(id) !== n.body && n.body.replace(/^#{1,6}[ \t]*$/gm, '').trim()) return;
  stubs.delete(id);
  store.purge(id);
  state.tabs = state.tabs.filter(t => t !== id);
  if (loaded === id) loaded = null;
}

let commitTimer = 0;
let loaded = null;
let base = '';
const hist = { undo: [], redo: [], last: '', timer: 0 };

let fresh;
try { fresh = new Set(JSON.parse(localStorage.getItem('npplus.fresh') || '[]')); } catch { fresh = new Set(); }

function setFresh(id, on) {
  if (fresh.has(id) === on) return;
  on ? fresh.add(id) : fresh.delete(id);
  if (fresh.size > 500) fresh.delete(fresh.values().next().value);
  try { localStorage.setItem('npplus.fresh', JSON.stringify([...fresh])); } catch {}
}

let spots;
try { spots = new Map(JSON.parse(localStorage.getItem('npplus.spots') || '[]')); } catch { spots = new Map(); }
let spotLine = -1;

export function saveSpot() {
  if (!loaded || !store.notes.get(loaded)) return;
  const line = state.mode === 'live' ? live.caretLine() : el.editor.value.slice(0, el.editor.selectionStart).split('\n').length - 1;
  spots.delete(loaded);
  spots.set(loaded, [Math.round(el.panes.scrollTop), line > -1 ? line : spots.get(loaded)?.[1] ?? -1]);
  while (spots.size > 300) spots.delete(spots.keys().next().value);
  try { localStorage.setItem('npplus.spots', JSON.stringify([...spots])); } catch {}
}

function restoreSpot(id) {
  const [top, line] = spots.get(id) || [0, -1];
  el.panes.scrollTop = top;
  requestAnimationFrame(() => loaded === id && (el.panes.scrollTop = top));
  spotLine = line;
  if (state.mode === 'live' && line > 0 && document.activeElement === el.live) { spotLine = -1; live.placeLine(line); }
  if (state.mode === 'source' && line > 0) {
    const at = el.editor.value.split('\n').slice(0, line).join('\n').length + 1;
    el.editor.setSelectionRange(at, at);
  }
}

function loadActive() {
  if (split && split.id === state.active) closeSplit();
  const n = store.notes.get(state.active);
  const has = !!n;
  const moving = loaded !== (n?.id ?? null);
  if (moving) saveSpot();
  $('nav').classList.toggle('at-home', !has);
  paintMnav();
  const rise = !has && el.blank.hidden;
  el.blank.hidden = has;
  el.main.classList.toggle('empty-note', !has);
  el.app.classList.toggle('home-page', !has);
  el.etools.classList.toggle('no-note', !has);
  for (const b of [el.pin, el.more, $('m-more'), $('lock-btn')]) b.disabled = !has;
  if (!has) { if (!el.findbar.hidden) closeFind(false); loaded = null; el.editor.value = ''; live.setSource(''); paintRail(null); applyLock(); paintHome(rise); if (rise) el.blank.scrollTop = 0; paintPos(); return; }
  if (moving && !REDUCED.matches) el.panes.animate(NOTE_IN, { duration: 160, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  if (loaded !== n.id) Object.assign(hist, { undo: [], redo: [], last: n.body });
  else if (el.editor.value !== n.body) { clearTimeout(hist.timer); hist.timer = 0; hist.last = n.body; }
  loaded = n.id;
  const { selectionStart: ss, selectionEnd: se } = el.editor;
  el.editor.value = n.body;
  if (!moving) el.editor.setSelectionRange(Math.min(ss, n.body.length), Math.min(se, n.body.length));
  if (state.mode === 'live') live.setSource(n.body, undefined, !moving); else grow();
  base = n.body;
  el.pin.classList.toggle('warm', !!n.pinned);
  el.pin.firstElementChild.classList.toggle('filled', !!n.pinned);
  el.pin.title = keyHint((n.pinned ? 'Unpin' : 'Pin') + ' note', 'pin');
  paintMeta(n);
  paintRail(n);
  paintStats(n.body);
  applyLock();
  if (moving) restoreSpot(n.id);
  scheduleGutter();
  paintPos();
  if (!el.findbar.hidden) runFind();
}

let gutterFrame = 0;
function scheduleGutter() {
  cancelAnimationFrame(gutterFrame);
  gutterFrame = requestAnimationFrame(paintGutter);
}

function paintGutter() {
  const g = $('gutter');
  if (!state.lines || !loaded || state.mode !== 'source') { g.hidden = true; g.textContent = ''; return; }
  g.hidden = false;
  const base = el.panes.getBoundingClientRect(), top = el.panes.scrollTop - base.top;
  const m = mirror();
  m.innerHTML = el.editor.value.split('\n').map(l => `<div>${escapeHtml(l) || '&nbsp;'}</div>`).join('');
  const half = parseFloat(getComputedStyle(m).lineHeight) / 2;
  const rows = [...m.children].map((d, i) => [d.getBoundingClientRect().top + half + top, i + 1]);
  g.style.width = Math.max(24, el.editor.getBoundingClientRect().left - base.left - 14) + 'px';
  g.innerHTML = rows.map(([y, n]) => `<i style="top:${y.toFixed(1)}px">${n}</i>`).join('');
}

let twFrame = 0;
function typewriter(e) {
  if (!loaded || (e?.type === 'keyup' && !/^(Arrow|Page|Home|End|Enter|Backspace|Delete)/.test(e.key))) return;
  cancelAnimationFrame(twFrame);
  twFrame = requestAnimationFrame(() => {
    let y;
    if (document.activeElement === el.editor) {
      const m = mirror(), mark = document.createElement('span');
      m.textContent = el.editor.value.slice(0, el.editor.selectionEnd);
      mark.textContent = '|';
      m.append(mark);
      const r = mark.getBoundingClientRect();
      y = r.top + r.height / 2;
      scheduleGutter();
    } else if (el.live.contains(document.activeElement)) {
      const s = getSelection();
      if (!s.rangeCount) return;
      const r = s.getRangeAt(0).cloneRange();
      r.collapse(false);
      let rect = r.getBoundingClientRect();
      if (!rect.height) rect = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).getBoundingClientRect();
      y = rect.top + rect.height / 2;
    } else return;
    const p = el.panes.getBoundingClientRect(), pad = Math.max(120, p.height * .25);
    if (state.typewriter) el.panes.scrollTop += y - (p.top + p.height * .45);
    else if (y > p.bottom - pad) el.panes.scrollTop += y - (p.bottom - pad);
  });
}

function mirror(id = 'src-mirror') {
  const m = $(id);
  m.style.cssText = `left:${el.editor.offsetLeft}px;top:${el.editor.offsetTop}px;width:${el.editor.clientWidth}px`;
  return m;
}

function paintPos() {
  if (!state.status || isMobile()) return;
  const two = el.live2.contains(document.activeElement) && split;
  const n = store.notes.get(two ? split.id : loaded), fx = n && factsOf(n);
  $('st-tasks').hidden = !fx?.tasks;
  if (fx?.tasks) $('st-tasks').textContent = `☑ ${fx.done}/${fx.tasks} to-dos`;
  $('st-save').textContent = !n ? '' : files.pending(n.id) ? 'Not saved to file' : store.isDirty(n.id) ? 'Saving…' : 'Saved';
  if (!n) { el.stPos.textContent = ''; return; }
  let pos = null, sel = '';
  if (state.mode === 'source' && !two && document.activeElement === el.editor) {
    const s = el.editor.selectionStart, ln = el.editor.value.slice(0, s).split('\n');
    pos = { line: ln.length, col: ln[ln.length - 1].length + 1 };
    sel = el.editor.value.slice(s, el.editor.selectionEnd);
  } else if (state.mode === 'live' || two) (pos = live.caretPos()) && pos.sel && (sel = getSelection().toString().replace(/​/g, ''));
  const w = sel && (sel.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
  el.stPos.textContent = (pos ? `Ln ${num(pos.line)}, Col ${num(pos.col)}${sel ? ` (${num(w)} word${w === 1 ? '' : 's'}, ${num(sel.length)} chars selected)` : ''}   ·   ` : '') + `${num((two ? split.src : el.editor.value).length)} chars`;
}

const find = { q: '', i: 0, hits: [], caseOn: false, timer: 0 };
const locate = (texts, off) => {
  let k = texts.length - 1;
  while (k > 0 && texts[k][1] > off) k--;
  return [texts[k][0], off - texts[k][1]];
};
const atomic = r => !!r.startContainer.parentElement?.closest('[contenteditable="false"]');

export function openFind(replace = false) {
  if (!loaded) return;
  commit();
  const sel = state.mode === 'source' ? el.editor.value.slice(el.editor.selectionStart, el.editor.selectionEnd) : getSelection().toString();
  el.findbar.hidden = false;
  layerPush('find');
  if (sel && !sel.includes('\n')) $('find-q').value = sel;
  if (replace) $('find-rep').hidden = false;
  $('find-q').focus();
  $('find-q').select();
  runFind();
}

function closeFind(select = true) {
  const h = find.hits[find.i];
  el.findbar.hidden = true;
  layerPop('find');
  CSS.highlights?.delete('find');
  CSS.highlights?.delete('find-cur');
  find.hits = [];
  $('src-hl').hidden = true;
  if (!select || !h) return;
  if (state.mode === 'source') { el.editor.focus(); el.editor.setSelectionRange(h[0], h[1]); }
  else { el.live.focus(); getSelection().removeAllRanges(); getSelection().addRange(h); }
}

function runFind(keep = false) {
  const q = $('find-q').value;
  const norm = t => find.caseOn ? t : t.toLowerCase(), nq = norm(q);
  find.q = q;
  find.hits = [];
  if (q && state.mode === 'source') {
    const v = norm(el.editor.value);
    for (let at = v.indexOf(nq); at >= 0 && find.hits.length < 5000; at = v.indexOf(nq, at + nq.length)) find.hits.push([at, at + q.length]);
  } else if (q) for (const b of el.live.children) {
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), texts = [];
    let t, all = '';
    while ((t = w.nextNode())) { texts.push([t, all.length]); all += t.data; }
    const v = norm(all);
    for (let at = v.indexOf(nq); at >= 0 && find.hits.length < 5000; at = v.indexOf(nq, at + nq.length)) {
      const r = document.createRange();
      r.setStart(...locate(texts, at));
      r.setEnd(...locate(texts, at + q.length));
      find.hits.push(r);
    }
  }
  find.i = keep ? Math.min(find.i, Math.max(0, find.hits.length - 1)) : 0;
  paintFind();
}

function paintFind() {
  const n = find.hits.length, h = find.hits[find.i];
  $('find-n').textContent = find.q ? n ? `${num(find.i + 1)} of ${num(n)}${n >= 5000 ? '+' : ''}` : 'No results' : '';
  $('find-case').classList.toggle('on', find.caseOn);
  if (state.mode === 'live' && window.Highlight) {
    CSS.highlights.set('find', new Highlight(...find.hits));
    CSS.highlights.set('find-cur', new Highlight(...(h ? [h] : [])));
  }
  paintSrcHits(h);
  if (!h) return;
  const p = el.panes.getBoundingClientRect();
  let y;
  if (state.mode === 'live') y = h.getBoundingClientRect().top;
  else {
    el.editor.setSelectionRange(h[0], h[1]);
    const m = mirror(), mark = document.createElement('span');
    m.textContent = el.editor.value.slice(0, h[0]);
    mark.textContent = '|';
    m.append(mark);
    y = mark.getBoundingClientRect().top;
    scheduleGutter();
  }
  if (y < p.top + 60 || y > p.bottom - 80) el.panes.scrollTop += y - p.top - p.height / 3;
}

function paintSrcHits(cur) {
  const m = $('src-hl'), v = el.editor.value;
  if (state.mode !== 'source' || !find.hits.length) return void (m.hidden = true);
  let at = 0;
  m.replaceChildren(...find.hits.flatMap(h => {
    const k = document.createElement('mark');
    k.textContent = v.slice(h[0], h[1]);
    if (h === cur) k.className = 'cur';
    const pre = v.slice(at, h[0]);
    at = h[1];
    return [pre, k];
  }), v.slice(at) + '\n');
  mirror('src-hl').hidden = false;
  m.scrollLeft = el.editor.scrollLeft;
}

function stepFind(d) {
  if (!find.hits.length) return;
  find.i = (find.i + d + find.hits.length) % find.hits.length;
  paintFind();
}

const readOnly = () => !loaded || isLocked(loaded) || state.reading;

function replaceOne() {
  const h = find.hits[find.i], r = $('find-r').value;
  if (!h) return;
  if (readOnly()) return toast(state.reading ? 'Leave reading view to edit' : 'This note is locked');
  if (state.mode === 'source') { el.editor.setRangeText(r, h[0], h[1], 'end'); onInput(); }
  else if (atomic(h)) return stepFind(1);
  else live.replaceRange(h, r);
  runFind(true);
  $('find-r').focus();
}

function replaceAll() {
  const r = $('find-r').value, hits = [...find.hits].reverse();
  if (!hits.length) return;
  if (readOnly()) return toast(state.reading ? 'Leave reading view to edit' : 'This note is locked');
  let n = 0;
  if (state.mode === 'source') { for (const [a, b] of hits) { el.editor.setRangeText(r, a, b, 'end'); n++; } onInput(); }
  else for (const h of hits) if (!atomic(h)) { live.replaceRange(h, r); n++; }
  toast(`Replaced ${num(n)}`);
  runFind();
  $('find-r').focus();
}

function bindFind() {
  $('find-q').addEventListener('input', () => runFind());
  el.editor.addEventListener('scroll', () => ($('src-hl').scrollLeft = el.editor.scrollLeft));
  $('find-q').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); }
  });
  $('find-r').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); (e.ctrlKey || e.metaKey) ? replaceAll() : replaceOne(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); }
  });
  $('find-prev').onclick = () => stepFind(-1);
  $('find-next').onclick = () => stepFind(1);
  $('find-case').onclick = () => { find.caseOn = !find.caseOn; runFind(true); };
  $('find-rep-t').onclick = () => { $('find-rep').hidden = !$('find-rep').hidden; if (!$('find-rep').hidden) $('find-r').focus(); };
  $('find-one').onclick = replaceOne;
  $('find-all').onclick = replaceAll;
  $('find-close').onclick = () => closeFind();
  el.findbar.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
}

const WORD = /^[\p{L}\p{N}'’-]{1,40}$/u;
let palSel = '';
const selText = () => (state.mode === 'source' && document.activeElement === el.editor ? el.editor.value.slice(el.editor.selectionStart, el.editor.selectionEnd) : getSelection().toString()).trim();

function setIgnore(words) {
  state.ignore = [...new Set(words.map(w => w.trim().toLowerCase()).filter(w => WORD.test(w)))].slice(0, 500);
  applyPrefs();
  saveUI();
  paintSettings();
}

export function ignoreSelection(word = selText()) {
  const w = word.toLowerCase();
  if (!WORD.test(w)) return toast('Select a single word first');
  if (state.ignore.includes(w)) return toast(`“${w}” is already ignored`);
  setIgnore([...state.ignore, w]);
  toast(`Spelling of “${w}” ignored`);
}

export function togglePref(k) {
  state[k] = !state[k];
  applyPrefs();
  saveUI();
  paintSettings();
  toast({ wrap: 'Word wrap', lines: 'Line numbers' }[k] + (state[k] ? ' on' : ' off'));
}

const FOLDER = `<svg viewBox="0 0 24 24" aria-hidden="true"><g class="fc">${SHAPES.folder}</g><g class="fo">${SHAPES.folderopen}</g></svg>`;
let extras = [];
try { extras = JSON.parse(localStorage.getItem('npplus.folders') || '[]').map(store.folderOf).filter(Boolean); } catch {}
const saveExtras = quiet => { try { localStorage.setItem('npplus.folders', JSON.stringify(extras)); } catch {} if (!quiet) itemChanged('folders'); };
let navs = {};
try { navs = JSON.parse(localStorage.getItem('npplus.nav') || '{}') || {}; } catch {}
const shut = new Set([].concat(navs.shut || []).filter(k => typeof k === 'string'));
const open = new Set([].concat(navs.open || []).filter(k => typeof k === 'string'));
const TAG_CAP = 24;
let allTags = navs.allTags === true;
const saveNav = () => { try { localStorage.setItem('npplus.nav', JSON.stringify({ shut: [...shut], open: [...open], allTags })); } catch {} };

let newIn = null;
export const scopeExtras = () => ({ tags: newIn == null && state.scope === 'tagged' ? [...state.tags] : [], pinned: newIn == null && state.scope === 'pinned' });
export const stub = (id, body) => stubs.set(id, body);
export const currentFolder = () => newIn ?? spaces.root();

export function fixedDir() {
  if (!state.newDir) return undefined;
  if (state.newDir === '/') return spaces.root();
  const f = [spaces.root(), state.newDir].filter(Boolean).join('/');
  return allFolders().some(([x]) => x === f) ? f : undefined;
}
export const newFolder = () => newIn ?? fixedDir() ?? currentFolder();

export function allFolders() {
  const counts = store.folders();
  for (const f of extras) f.split('/').forEach((_, i, a) => { const p = a.slice(0, i + 1).join('/'); if (!counts.has(p)) counts.set(p, 0); });
  return treeOrder(new Map([...counts].filter(([f]) => spaces.hasFolder(f))));
}

const parentOf = f => f.split('/').slice(0, -1).join('/');
const leaf = f => f.split('/').pop();

function treeOrder(counts) {
  const kids = new Map(), rank = new Map(state.forder.map((f, i) => [f, i])), seen = new Map();
  if (state.fsort === 'recent') for (const n of store.live()) {
    const parts = (n.folder || '').split('/');
    parts.forEach((_, i) => { const p = parts.slice(0, i + 1).join('/'); if (p && (seen.get(p) || 0) < n.updated) seen.set(p, n.updated); });
  }
  for (const f of counts.keys()) { const p = counts.has(parentOf(f)) ? parentOf(f) : null; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(f); }
  const az = (a, b) => collator.compare(leaf(a), leaf(b));
  const cmp = {
    az, za: (a, b) => az(b, a),
    count: (a, b) => counts.get(b) - counts.get(a) || az(a, b),
    recent: (a, b) => (seen.get(b) || 0) - (seen.get(a) || 0) || az(a, b),
    custom: (a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9) || az(a, b),
  }[state.fsort] || az;
  const out = [], walk = p => (kids.get(p) || []).sort(cmp).forEach(f => { out.push([f, counts.get(f)]); walk(f); });
  walk(null);
  return out;
}

function fitOrder(list, max = 6000) {
  list = [...new Set(list)];
  while (list.length && JSON.stringify(list).length > max) list.pop();
  return list;
}

function setOrder(list) {
  state.fsort = 'custom';
  state.forder = fitOrder(list);
  saveUI();
  paintNav();
}

function folderSortMenu(x, y) {
  openMenu(x, y, [['Sort folders', 'head']].concat(Object.entries(FSORTS).map(([k, label]) => [(state.fsort === k ? '● ' : '') + label, '', () => {
    if (k === 'custom' && state.fsort !== 'custom') state.forder = fitOrder(allFolders().map(([f]) => f));
    state.fsort = k;
    saveUI();
    paintNav();
    if (k === 'custom') toast(isMobile() ? 'Press and hold a folder for Move up / Move down' : 'Drag folders to arrange them', 3500);
  }])).concat([
    null,
    ['Sort notes', 'head'],
    ...Object.entries(SORTS).map(([k, o]) => [`${state.sort === k ? '● ' : ''}${o.label}${state.sort === k ? `, ${(state.dir === 'asc' ? o.up : o.down).toLowerCase()}` : ''}`, '', () => setSort(k)]),
    null,
    ['Fold all folders', 'above', () => { open.clear(); shut.add('/'); saveNav(); paintNav(); }],
  ]));
}

async function moveFolder(f, to) {
  to = store.folderOf(to);
  if (!to || to === f || to.startsWith(f + '/')) return null;
  const taken = new Set(allFolders().map(([x]) => x));
  for (let i = 2, base = to; taken.has(to); i++) to = `${base} ${i}`;
  if (store.live().some(n => n.folder === f || n.folder.startsWith(f + '/'))) await bulkSnapshot(`Before moving folder “${f}” to “${to}”`);
  const swap = x => x === f || x.startsWith(f + '/') ? to + x.slice(f.length) : x;
  const fixedWas = state.newDir === '/' ? '' : fixedDir();
  for (const n of store.live()) if (n.folder === f || n.folder.startsWith(f + '/')) store.update(n.id, { folder: swap(n.folder) }, { keep: true });
  extras = extras.map(swap);
  swapPins(swap);
  const fixed = fixedWas && swap(fixedWas);
  if (fixed !== fixedWas) state.newDir = spaces.rel(fixed);
  if (!extras.includes(to) && !store.live().some(n => n.folder === to || n.folder.startsWith(to + '/'))) extras.push(to);
  saveExtras();
  state.forder = fitOrder(state.forder.map(swap));
  for (const x of [...open]) if (x === f || x.startsWith(f + '/')) { open.delete(x); open.add(swap(x)); }
  if (parentOf(to)) open.add(parentOf(to));
  saveNav();
  refreshList();
  saveUI();
  return to;
}

async function relocate(f, to, pos) {
  const back = f;
  const at = to === f ? f : await moveFolder(f, to);
  if (!at) return;
  if (pos) {
    const list = allFolders().map(([x]) => x).filter(x => x !== at), i = list.indexOf(pos.of);
    list.splice(i < 0 ? list.length : i + (pos.after ? 1 : 0), 0, at);
    setOrder(list);
  }
  if (at === back) return;
  toast(parentOf(at) && parentOf(at) !== spaces.root() ? `Moved “${leaf(at)}” into “${leaf(parentOf(at))}”` : `Moved “${leaf(at)}” to the top level`, 5000, {
    label: 'Undo', run: () => moveFolder(at, back),
  });
}

// The pinned folder that holds f (f itself included), the nearest one: it and everything under it shows in Pinned, not in Folders.
const pinOwner = f => state.pinDirs.filter(p => f === p || (f || '').startsWith(p + '/')).sort((a, b) => b.length - a.length)[0];

function swapPins(fn) {
  state.pinDirs = fitOrder(state.pinDirs.map(fn), 3000);
  state.pinOrder = fitOrder(state.pinOrder.map(k => k[0] === '/' ? '/' + fn(k.slice(1)) : k), 3000);
}

function pinDir(f) {
  if (!state.pinDirs.includes(f)) state.pinDirs = fitOrder([...state.pinDirs, f], 3000);
  shut.delete('pinned');
  saveNav();
  if (!extras.includes(f)) { extras.push(f); saveExtras(); }
  saveUI();
  paintNav();
}

// Puts pins (note ids, '/' + folder paths) before or after the pin `by`, or first without one, pinning any that aren't yet.
function placePins(keys, by, after) {
  if (keys.includes(by)) return;
  for (const k of keys) {
    if (k[0] === '/') pinDir(k.slice(1));
    else if (!store.notes.get(k)?.pinned) store.update(k, { pinned: true }, { silent: true, keep: true });
  }
  const all = pinKeys(store.live().filter(n => n.pinned).sort(comparator()).map(n => n.id));
  const list = all.filter(k => !keys.includes(k)), i = by ? list.indexOf(by) : -1;
  list.splice(i < 0 ? 0 : i + (after ? 1 : 0), 0, ...all.filter(k => keys.includes(k)));
  state.pinOrder = fitOrder(list, 3000);
  state.pinDirs = list.filter(k => k[0] === '/').map(k => k.slice(1));
  saveUI();
  refreshList();
  paintNav();
  if (keys.includes(state.active)) loadActive();
}

// The pins on screen, in order: the Tree's Pinned section, or the pinned notes at the top of the list.
let pinList = [];
const pinsHere = () => treeHome() ? pinList
  : state.pinTop && !state.query.trim() && !['trash', 'templates'].includes(state.scope) ? items.filter(x => x.id && x.pinned).map(x => x.id) : [];
function nudgePin(k, step, list = pinsHere()) {
  const by = list.includes(k) && list[list.indexOf(k) + step];
  if (by) placePins([k], by, step > 0);
}

function unpinDir(f) {
  state.pinDirs = state.pinDirs.filter(x => x !== f);
  state.pinOrder = state.pinOrder.filter(k => k !== '/' + f);
  if (parentOf(f)) open.add(parentOf(f));
  saveNav();
  saveUI();
  paintNav();
}

function nudgeFolder(f, step) {
  if (state.pinDirs.includes(f)) return nudgePin('/' + f, step, pinList);
  const list = allFolders().map(([x]) => x), sibs = list.filter(x => parentOf(x) === parentOf(f) && !state.pinDirs.includes(x)), i = sibs.indexOf(f), j = i + step;
  if (j < 0 || j >= sibs.length) return;
  const out = list.filter(x => x !== f), at = out.indexOf(sibs[j]);
  out.splice(step > 0 ? at + 1 : at, 0, f);
  setOrder(out);
}

function pickParent(f) {
  const bad = x => x === f || x.startsWith(f + '/') || x === parentOf(f);
  openPicker(`Move “${leaf(f)}” into…`, allFolders().filter(([x]) => !bad(x) && x !== spaces.root()).map(([x]) => ({ label: spaces.rel(x), sub: '', run: () => relocate(f, x + '/' + leaf(f)) })));
}

function patchRows(box, html) {
  const rows = html.split(/(?=<button class="nv)/).filter(Boolean), old = box._rows, kids = box.children;
  if (!old || old.length !== kids.length) { box.innerHTML = html; box._rows = kids.length === rows.length ? rows : null; return; }
  let p = 0, s = 0;
  while (p < old.length && p < rows.length && old[p] === rows[p]) p++;
  while (s < old.length - p && s < rows.length - p && old[old.length - 1 - s] === rows[rows.length - 1 - s]) s++;
  const end = kids[old.length - s] || null;
  for (let i = old.length - s - 1; i >= p; i--) kids[i].remove();
  const mid = rows.slice(p, rows.length - s).join('');
  if (mid) end ? end.insertAdjacentHTML('beforebegin', mid) : box.insertAdjacentHTML('beforeend', mid);
  box._rows = kids.length === rows.length ? rows : null;
}

function paintNav() {
  const { scope, tags } = state, q = state.query.trim(), live = store.live();
  const vis = live.filter(n => !isTemplate(n) && !store.meta(n).archived && !store.meta(n).todo && spaces.has(n)), wr = spaces.root();
  $('nv-pinned').textContent = vis.filter(n => n.pinned).length || '';
  $('nv-tpl').textContent = live.filter(isTemplate).length || '';
  for (const b of $('nav').querySelectorAll('[data-nav]')) b.classList.toggle('on', b.dataset.nav === 'tidy' ? !$('tidy').hidden : b.dataset.nav === scope);
  const fl = allFolders().filter(([f]) => f !== wr), parents = new Set(fl.filter(([f]) => !state.pinDirs.includes(f)).map(([f]) => parentOf(f)));
  // With no folders the Tree has only loose notes under this heading, so a first run read "Folders" over notes.
  const fhead = $('nav').querySelector('[data-shut="folders"] span');
  if (fhead) fhead.textContent = !fl.length ? 'Notes' : 'Folders';
  const shown = f => f === wr || open.has(f);
  const hid = (f, pin = '') => f.split('/').some((_, i, a) => { const k = a.slice(0, i + 1).join('/'); return i < a.length - 1 && k.length >= pin.length && !shown(k); });
  const owner = new Map(fl.map(([f]) => [f, pinOwner(f)]));
  const depth = f => (owner.get(f) ? f.slice(parentOf(owner.get(f)).length).replace(/^\//, '') : spaces.rel(f)).split('/').length - 1;
  const held = new Map(), sums = new Map(), dated = state.sort === 'created' ? created : n => n.updated, cmp = comparator(), pcmp = pinCmp(cmp);
  for (const n of vis) {
    const f = (n.folder || '') === wr ? '/' : n.folder;
    (held.get(f) || held.set(f, []).get(f)).push(n);
    if (f !== '/') f.split('/').forEach((_, i, a) => { const k = a.slice(0, i + 1).join('/'); sums.set(k, (sums.get(k) || 0) + 1); });
  }
  for (const l of held.values()) l.sort((a, b) => (state.pinTop ? !!b.pinned - !!a.pinned : 0) || (state.pinTop && a.pinned ? pcmp : cmp)(a, b));
  const row = (n, f, d) => { const m = store.meta(n), own = f === undefined, flat = own || f === '/'; return `<button class="nv nt${flat ? ' flat' : ''}${n.tags.length ? ' tagged' : ''}${n.id === state.active ? ' sel' : ''}${picked.has(n.id) ? ' picked' : ''}${fresh.has(n.id) ? ' fresh' : ''}${m.label ? ' labeled' : ''}" data-note="${escapeAttr(n.id)}"${own ? '' : ` data-in="${escapeAttr(f)}"`} draggable="true" style="${flat ? '' : `--d:${d}`}${n.tags.length ? `;--h:${hue(n.tags[0])}` : ''}${m.label ? `;--lc:${store.LABELS[m.label]}` : ''}" title="${escapeAttr(n.title || 'Untitled')} · ${fmt(dated(n))}${fresh.has(n.id) ? ' · Changed on another device' : ''}"><b class="nt-i">${n.pinned && !flat ? PIN : ''}${n.icon ? `<em>${n.icon}</em>` : ''}</b><span>${escapeHtml(n.title || 'Untitled')}</span></button>`; };
  const notesIn = (f, d) => {
    const l = held.get(f) || [], cap = Math.max(more.get(f) || TREE_CAP, l.findIndex(n => n.id === state.active) + 1);
    return l.slice(0, cap).map(n => row(n, f, d)).join('')
      + (l.length > cap ? `<button class="nv nt nv-more${f === '/' ? ' flat' : ''}" data-treemore="${escapeAttr(f)}" style="--d:${d}"><span>Show ${num(Math.min(TREE_CAP, l.length - cap))} more of ${num(l.length - cap)}</span></button>` : '');
  };
  const stack = [], unwind = d => { let out = ''; while (stack.length && stack.at(-1)[1] >= d) { const [f, k] = stack.pop(); out += notesIn(f, k + 1); } return out; };
  const twists = f => parents.has(f) || held.has(f), loose = (held.get('/') || []).length;
  const lastOf = (rowsF, i) => { const d = depth(rowsF[i][0]); let j = i + 1; while (j < rowsF.length && depth(rowsF[j][0]) > d) j++; return j >= rowsF.length || depth(rowsF[j][0]) < d; };
  const dirs = rowsF => rowsF.map(([f], i) => unwind(depth(f)) + (shown(f) && stack.push([f, depth(f)]) ? '' : '') + `<button class="nv${navPick.has(f) ? ' fpick' : ''}${lastOf(rowsF, i) ? ' last' : ''}${parents.has(f) ? ' parent' : ''} adds" data-folder="${escapeAttr(f)}" draggable="true" style="--d:${depth(f)}" title="${escapeAttr(f)} · ${num(sums.get(f) || 0)} note${(sums.get(f) || 0) === 1 ? '' : 's'}"><span class="tw${shown(f) ? '' : ' shut'}"${twists(f) ? ` data-twist="${escapeAttr(f)}"` : ''}>${twists(f) ? CHEV : ''}</span>${FOLDER}<span>${escapeHtml(f.split('/').pop())}</span><i>${num(sums.get(f) || 0)}</i><b class="nt-add" data-newin="${escapeAttr(f)}" title="New note here">${ICON.plus}</b></button>`).join('') + unwind(0);
  const boxes = [$('nav-pinned'), $('nav-folders')], box = boxes[1], from = boxes.indexOf(document.activeElement?.parentNode), at = from > -1 ? document.activeElement.dataset : null;
  pinList = pinKeys(vis.filter(n => n.pinned).sort(cmp).map(n => n.id)).filter(k => k[0] !== '/' || owner.has(k.slice(1)));
  $('nav-pinned-sec').hidden = !pinList.length;
  patchRows(boxes[0], pinList.map(k => { const p = k[0] === '/' && k.slice(1); return p ? dirs(fl.filter(([f]) => owner.get(f) === p && !hid(f, p))) : row(store.notes.get(k)); }).join(''));
  patchRows(box, dirs(fl.filter(([f]) => !owner.get(f) && !hid(f)))
    + (fl.length && loose ? `<button class="nv loose" data-folder="/"><span class="tw${shut.has('/') ? ' shut' : ''}" data-twist="/">${CHEV}</span>${FOLDER}<span>No folder</span><i>${num(loose)}</i></button>` : '')
    + (loose && !(fl.length && shut.has('/')) ? notesIn('/', fl.length ? 1 : 0) : '')
    || `<button class="nv nv-more" data-fnew><span class="tw"></span>${FOLDER}<span>New folder…</span></button>`);
  if (at) [...boxes[from].children, ...boxes[1 - from].children].find(b => at.note ? b.dataset.note === at.note : at.folder !== undefined && b.dataset.folder === at.folder)?.focus({ preventScroll: true });
  const tc = store.tagCounts(), picks = t => scope === 'tagged' && tags.has(t);
  const cut = !allTags && tc.length > TAG_CAP + 3;
  patchRows($('nav-tags'), (cut ? tc.filter(([t], i) => i < TAG_CAP || picks(t)) : tc).map(([t, c]) => `<button class="nv${picks(t) ? ' on' : ''}" data-tag="${escapeAttr(t)}" style="--h:${hue(t)}" title="#${escapeAttr(t)} · ${num(c)} note${c === 1 ? '' : 's'}"><b class="hash">#</b><span>${escapeHtml(t)}</span><i>${num(c)}</i></button>`).join('')
    + (tc.length > TAG_CAP + 3 ? `<button class="nv nv-more" data-moretags><b class="hash"></b><span>${cut ? `All ${num(tc.length)} tags` : 'Fewer'}</span></button>` : '')
    || '<p class="nav-empty">Type #idea in a note to tag it</p>');
  $('nav-saved-sec').hidden = !state.saved.length;
  $('nav-saved').innerHTML = state.saved.map(x => `<button class="nv${x === q ? ' on' : ''}" data-q="${escapeAttr(x)}">${ICON.search}<span>${escapeHtml(x)}</span><b class="unsave" data-unsave="${escapeAttr(x)}" title="Remove" aria-label="Remove saved search">×</b></button>`).join('');
  for (const sec of $('nav').querySelectorAll('[data-sec]')) sec.classList.toggle('shut', shut.has(sec.dataset.sec));
}

const TREE_CAP = 100, more = new Map();
// Phones open Notes on Recent, a flat list with previews whose rows can be swiped; the tree is its Folders chip. Per device.
const PVIEW = 'npplus.phone-view';
let phoneView = localStorage.getItem(PVIEW) === 'folders' ? 'folders' : 'recent';
const setPhoneView = v => { phoneView = v; try { localStorage.setItem(PVIEW, v); } catch {} };
const atHome = () => !state.query.trim() && state.scope === 'all';
const treeHome = () => atHome() && !(isPhone() && phoneView === 'recent');
function toTree() {
  el.q.value = state.query = '';
  setScope('all');
}

function foldDir(k) {
  const s = k === '/' ? shut : open;
  s.has(k) ? s.delete(k) : s.add(k);
  saveNav();
  paintNav();
}

// Shows a folder where it lives: back to the tree, unfolded down to it.
function openDir(f) {
  if (isPhone()) setPhoneView('folders');
  unfoldTo(f);
  setScope('all');
}

function unfoldTo(f) {
  if (!f || f === '/' || f === spaces.root()) shut.delete('/');
  else {
    const pin = pinOwner(f);
    if (pin) shut.delete('pinned');
    f.split('/').forEach((_, i, a) => { const k = a.slice(0, i + 1).join('/'); if (!pin || k.length >= pin.length) open.add(k); });
  }
  saveNav();
}

const pinRow = id => !shut.has('pinned') && [...$('nav-pinned').children].find(b => b.dataset.note === id);
const treeRow = (k, v) => [...shut.has('pinned') ? [] : $('nav-pinned').children, ...$('nav-folders').children].find(b => b.dataset[k] === v);
function revealNote(id) {
  const n = store.notes.get(id);
  if (n && !n.deleted && !isTemplate(n) && !store.meta(n).archived && !store.meta(n).todo && spaces.has(n) && !pinRow(id) && !treeRow('note', id)) { unfoldTo(n.folder); paintNav(); }
  for (const r of $('nav').querySelectorAll('.nt')) r.classList.toggle('sel', r.dataset.note === id);
  (pinRow(id) || treeRow('note', id))?.scrollIntoView({ block: 'nearest' });
}

function treeKey(e) {
  const b = e.target.closest('#nav-folders .nv, #nav-pinned .nv');
  if (!b || e.ctrlKey || e.metaKey || e.altKey) return;
  const { folder: f, note: id } = b.dataset, all = [...b.parentNode.children], i = all.indexOf(b), folded = f !== undefined && b.querySelector('.tw.shut'), k = e.key;
  if (k === 'ArrowDown' || k === 'ArrowUp') all[i + (k === 'ArrowDown' ? 1 : -1)]?.focus();
  else if (k === 'ArrowRight' && f !== undefined) folded ? foldDir(f) : all[i + 1]?.focus();
  else if (k === 'ArrowLeft') f !== undefined && !folded && b.querySelector('[data-twist]') ? foldDir(f) : (!id || b.dataset.in) && treeRow('folder', id ? b.dataset.in : parentOf(f || ''))?.focus();
  else if (k === 'Delete' && picked.size) selAct('trash');
  else if (!id || /^[jk]$/i.test(k)) return;
  else { cursor = id; if (!listKey(e)) return; }
  e.preventDefault();
  e.stopPropagation();
}

const navPick = new Set();
let navAnchor = null;

function newHere(f) {
  openDir(f);
  newIn = f;
  try { onCommand('new'); } finally { newIn = null; }
}

function dirMenu(x, y, f) {
  if (navPick.size > 1 && navPick.has(f)) return openMenu(x, y, [
    spaces.on() && [`Move ${navPick.size} folders to workspace…`, 'side', () => setTimeout(() => pickFolderSpace([...navPick]))],
    ['Clear selection', 'x', () => { navPick.clear(); paintNav(); }],
  ]);
  openMenu(x, y, [
    ['New note here', 'plus', () => newHere(f)],
    ['New subfolder…', 'folderplus', () => askFolder(f).then(s => {
      if (!s) return;
      open.add(f);
      saveNav();
      openDir(s);
    })],
    [state.pinDirs.includes(f) ? 'Unpin folder' : 'Pin folder', 'star', () => state.pinDirs.includes(f) ? unpinDir(f) : pinDir(f)],
    ['Rename…', 'pencil', () => renameFolder(f)],
    null,
    ['Move up', 'above', () => nudgeFolder(f, -1)],
    ['Move down', 'below', () => nudgeFolder(f, 1)],
    ['Move into…', 'folder', () => setTimeout(() => pickParent(f))],
    parentOf(f) && parentOf(f) !== spaces.root() && ['Move to top level', 'top', () => relocate(f, (spaces.root() ? spaces.root() + '/' : '') + leaf(f))],
    spaces.on() && ['Move to workspace…', 'window', () => setTimeout(() => pickFolderSpace([f]))],
    null,
    ['Delete folder', 'trash', () => deleteFolder(f), 1],
  ]);
}

function placeFoot() {
  const foot = el.side.querySelector('.side-foot'), bar = document.querySelector('#app > .status'), ws = $('nv-ws');
  const sync = state.status && !isPhone() ? bar : foot;
  if (el.syncBtn.parentNode !== sync) sync.prepend(el.syncBtn);
  const low = !isMobile();
  if (low && ws.parentNode !== foot) foot.prepend(ws);
  else if (!low && ws.parentNode === foot) el.side.prepend(ws);
  el.app.classList.toggle('ws-foot', low);
  // Desktop with a mouse (build 223): the note toolbar sits in the title bar, one row like a Mac app.
  const up = BAR.matches, cap = el.app.querySelector('.capbar');
  if (up && el.etools.parentNode !== cap) cap.insertBefore(el.etools, cap.querySelector('.tb-right'));
  else if (!up && el.etools.parentNode !== el.main) el.main.prepend(el.etools);
  el.etools.toggleAttribute('data-tauri-drag-region', up);
  el.app.classList.toggle('bar-tools', up);
}
const BAR = matchMedia('(min-width: 901px) and (hover: hover), (min-width: 701px) and (pointer: fine) and (hover: hover)');

// The sidebar is the tree while you're in All notes (a phone's Recent view is the list), and the list with a way back for a search, a tag or a place.
function showTree() {
  const on = treeHome();
  const home = atHome(), was = el.side.classList.contains('at-notes');
  el.side.classList.toggle('at-notes', home);
  if (home !== was) home ? layerPop('pagelist') : layerPush('pagelist', { scope: state.scope, tags: [...state.tags], q: state.query });
  if (el.side.classList.contains('nav-level') === on) return;
  el.side.classList.toggle('nav-level', on);
  if (!on) requestAnimationFrame(paintRows);
}

async function askFolder(parent = '') {
  const name = await modal({
    title: parent ? 'New subfolder' : 'New folder', value: '', placeholder: 'Folder name', ok: 'Create',
    note: parent ? `Inside “${parent}”. Use / to nest deeper.` : 'Use / to nest one inside another, like Work/Clients.',
  });
  const f = name && store.folderOf((parent ? parent + '/' : '') + name);
  if (!f) return '';
  if (!extras.includes(f)) { extras.push(f); saveExtras(); }
  return f;
}

export const moveToFolder = (ids, f) => moveNotes([].concat(ids).map(id => [id, f]));
async function moveNotes(pairs) {
  const to = new Map(pairs.map(([id, f]) => [id, store.folderOf(f)]));
  const hit = lockedOut([...to.keys()]).map(id => store.notes.get(id)).filter(n => n && n.folder !== to.get(n.id));
  if (!hit.length) return;
  const dirs = new Set(hit.map(n => to.get(n.id))), f = dirs.size === 1 ? [...dirs][0] : `${num(dirs.size)} folders`;
  if (hit.length > 20) await bulkSnapshot(`Before moving ${num(hit.length)} notes to ${f || 'no folder'}`);
  const was = hit.map(n => [n.id, n.folder]);
  hit.forEach(n => store.update(n.id, { folder: to.get(n.id) }, { silent: hit.length > 1, keep: true }));
  folderMoved(hit);
  const many = hit.length > 1 && `${num(hit.length)} notes`;
  toast(f ? `${many ? many + ' moved' : 'Moved'} to ${f}` : `${many || 'Note'} removed from folder`, hit.length > 1 ? 8000 : 5000, {
    label: 'Undo', run: () => {
      const back = was.filter(([id]) => store.notes.get(id)?.folder === to.get(id));
      back.forEach(([id, folder]) => store.update(id, { folder }, { silent: back.length > 1, keep: true }));
      folderMoved(back.map(([id]) => store.notes.get(id)));
      toast(back.length === 1 ? 'Moved back' : `Moved ${num(back.length)} notes back`);
    },
  });
}

export async function bulkSnapshot(label) {
  commit();
  await history.snapshot('safety', label).catch(e => console.error(e));
}

function labelMenu(x, y, ids, above) {
  const cur = ids.length === 1 ? store.meta(store.notes.get(ids[0])).label : null;
  openMenu(x, y, [
    ...Object.entries(store.LABELS).map(([k, c]) => [(k === cur ? '● ' : '') + k[0].toUpperCase() + k.slice(1), 'dot:' + c, () => setLabel(ids, k)]),
    null,
    ['No color', 'x', () => setLabel(ids, null)],
  ], above);
}

function setLabel(ids, label) {
  ids = lockedOut(ids);
  ids.forEach(id => store.setMeta(id, { label }, { silent: ids.length > 1 }));
  refreshList();
  if (ids.includes(loaded)) paintMeta(store.notes.get(loaded));
}

export function archive(ids, on) {
  const hit = lockedOut(ids).filter(id => store.notes.get(id) && store.meta(store.notes.get(id)).archived !== on);
  if (!hit.length) return;
  hit.forEach(id => store.setMeta(id, { archived: on }, { silent: hit.length > 1 }));
  refreshList();
  const many = hit.length > 1 ? `${num(hit.length)} notes` : `“${store.notes.get(hit[0]).title}”`;
  toast(on ? `Archived ${many}` : `${many} back in your notes`, 5000, {
    label: 'Undo', run: () => { hit.forEach(id => store.setMeta(id, { archived: !on }, { silent: hit.length > 1 })); refreshList(); },
  });
}

export function lockNote(id, on) {
  if (!store.notes.get(id) || !!isLocked(id) === on) return;
  if (id === loaded) commit();
  store.setMeta(id, { locked: on }, { keep: true });
  if (id === loaded || id === split?.id) { applyLock(); paintTabs(); }
  refreshList();
  toast(on ? 'Locked · read-only until you unlock it' : 'Unlocked · you can edit it again', 4000, { label: on ? 'Undo' : 'Lock again', run: () => lockNote(id, !on) });
}

const toggleLock = () => loaded && !store.notes.get(loaded)?.deleted && lockNote(loaded, !isLocked(loaded));
let lockHintAt = 0;
function lockHint() {
  if (Date.now() - lockHintAt < 4000) return;
  lockHintAt = Date.now();
  toast('This note is locked', 4000, { label: 'Unlock', run: () => loaded && lockNote(loaded, false) });
}

export const isLocked = id => store.meta(store.notes.get(id)).locked;

export function lockedOut(ids) {
  const all = [].concat(ids), shut = all.filter(id => store.notes.get(id) && isLocked(id));
  if (shut.length) toast(shut.length === 1 ? `“${store.notes.get(shut[0]).title}” is locked, so it was left as it is` : `${num(shut.length)} locked notes were left as they are`, 6000,
    { label: 'Unlock', run: () => shut.forEach(id => lockNote(id, false)) });
  return all.filter(id => !shut.includes(id));
}

function applyLock() {
  const gone = !!loaded && !!store.notes.get(loaded)?.deleted, on = !!loaded && isLocked(loaded) || gone;
  el.live.contentEditable = on || state.reading ? 'false' : 'true';
  el.editor.readOnly = on || state.reading;
  el.main.classList.toggle('locked', on);
  el.etools.classList.toggle('locked', on);
  $('lock-chip').hidden = !on || gone || state.reading;
  const lk = !!loaded && !gone && !!isLocked(loaded), lb = $('lock-btn');
  lb.classList.toggle('on', lk);
  lb.innerHTML = lk ? ICON.lock : ICON.unlock;
  lb.title = keyHint(lk ? 'Unlock note' : 'Lock note (read-only)', 'lock');
  lb.setAttribute('aria-label', lk ? 'Unlock note' : 'Lock note');
  lb.hidden = gone;
  $('trash-bar').hidden = !gone;
  $('read-chip').hidden = !state.reading;
  $('tpl-chip').hidden = !loaded || !isTemplate(store.notes.get(loaded));
  if (split) el.live2.contentEditable = isLocked(split.id) || state.reading ? 'false' : 'true';
}

export function toggleReading(on = !state.reading) {
  if (on === !!state.reading) return;
  if (on) { commit(); hideBubble(); if (state.mode === 'source') setMode('live'); document.activeElement?.blur?.(); }
  state.reading = on;
  el.app.classList.toggle('reading', on);
  applyLock();
  toast(on ? (docked() ? 'Reading view · tap Reading · Edit to edit' : 'Reading view · Esc to edit') : 'Back to editing', 1600);
}

function folderMoved(hit) {
  refreshList();
  const n = store.notes.get(loaded);
  if (n && hit.includes(n)) { paintMeta(n); paintRail(n); }
}

function folderMenu(x, y, ids, above) {
  ids = [].concat(ids);
  const n = ids.length === 1 && store.notes.get(ids[0]), near = n ? likely(n.id) : [];
  openMenu(x, y, [
    ...near.map(f => [`${spaces.rel(f)} (suggested)`, 'folder', () => moveToFolder(ids, f)]),
    near.length && null,
    ...allFolders().map(([f]) => [(n && f === n.folder ? '● ' : '') + f, 'folder', () => moveToFolder(ids, f)]),
    null,
    ['New folder…', 'plus', () => askFolder().then(f => f && moveToFolder(ids, f))],
    (!n || !!n.folder) && ['Remove from folder', 'folderout', () => moveToFolder(ids, '')],
    spaces.on() && ['Move to workspace…', 'window', () => setTimeout(() => pickSpace(ids))],
  ], above);
}

async function renameFolder(f) {
  const name = await modal({ title: 'Rename folder', value: f, placeholder: 'Folder name', ok: 'Rename' });
  const to = name && store.folderOf(name);
  if (to && to !== f) await moveFolder(f, to);
}

async function deleteFolder(f) {
  const parent = f.split('/').slice(0, -1).join('/');
  const hit = store.live().filter(n => n.folder === f || n.folder.startsWith(f + '/'));
  if (hit.length && !(await modal({
    title: 'Delete folder', ok: 'Delete folder', danger: true,
    note: `“${f}” goes away. Its ${num(hit.length)} note${hit.length === 1 ? '' : 's'} move to ${parent || 'no folder'} — no notes are deleted.`,
  }))) return;
  if (hit.length) await bulkSnapshot(`Before deleting folder “${f}”`);
  for (const n of hit) store.update(n.id, { folder: parent }, { keep: true });
  extras = extras.filter(x => x !== f && !x.startsWith(f + '/'));
  state.pinDirs = state.pinDirs.filter(x => x !== f && !x.startsWith(f + '/'));
  saveExtras();
  refreshList();
  saveUI();
}

function bindNav() {
  const nav = $('nav');
  addEventListener('keydown', e => { if (e.key === 'Escape' && navPick.size) { navPick.clear(); paintNav(); } });
  $('place-back').onclick = toTree;
  matchMedia('(max-width: 700px)').addEventListener('change', () => { placeFoot(); refreshList(); applyRows(); });
  NARROW.addEventListener('change', () => { placeFoot(); applyRows(); refreshList(); });
  BAR.addEventListener('change', placeFoot);
  NARROW.addEventListener('change', () => {
    if (!isMobile() && state.side !== (deskSide ?? true)) toggleSide(deskSide ?? true, false);
    fitPanes();
  });
  ROOMY.addEventListener('change', fitPanes);
  nav.addEventListener('click', e => {
    const t = e.target, tw = t.closest('[data-twist]'), sh = t.closest('[data-shut]'), un = t.closest('[data-unsave]');
    if (tw || sh) {
      if (tw) return foldDir(tw.dataset.twist);
      const k = sh.dataset.shut;
      shut.has(k) ? shut.delete(k) : shut.add(k);
      saveNav();
      return paintNav();
    }
    if (t.closest('[data-moretags]')) { allTags = !allTags; saveNav(); return paintNav(); }
    if (un) return toggleSaved(un.dataset.unsave);
    const ni = t.closest('[data-newin]')?.dataset.newin, tm = t.closest('[data-treemore]')?.dataset.treemore, nt = t.closest('.nt')?.dataset.note;
    if (ni !== undefined) return newHere(ni);
    if (tm !== undefined) { more.set(tm, (more.get(tm) || TREE_CAP) + TREE_CAP); return paintNav(); }
    if (nt) return clickRow(e, nt);
    if (t.closest('[data-fsort]')) { const r = t.closest('[data-fsort]').getBoundingClientRect(); return folderSortMenu(r.left, r.bottom + 4); }
    if (t.closest('[data-fnew]')) return askFolder(currentFolder()).then(f => { if (f) { openDir(f); } });
    const b = t.closest('.nv');
    if (!b) return;
    const { nav: n, folder: f, tag, q } = b.dataset, add = e.ctrlKey || e.metaKey;
    if (n === 'home') {
      goHome();
      if (isMobile()) toggleSide(false);
      return;
    }
    if (n === 'tasks') return openTodos();
    if (n === 'cal') return openCalendar();
    if (n === 'tidy') return $('tidy').hidden ? openTidy() : closeTidy();
    if (q !== undefined) { el.q.value = state.query = state.query.trim() === q ? '' : q; el.list.scrollTop = 0; refreshList(); }
    else if (f !== undefined && f !== '/' && spaces.on() && (add || e.shiftKey)) {
      const rowsF = [...$('nav').querySelectorAll('[data-folder]')].map(x => x.dataset.folder), a = rowsF.indexOf(navAnchor), z = rowsF.indexOf(f);
      if (e.shiftKey && a > -1) rowsF.slice(Math.min(a, z), Math.max(a, z) + 1).forEach(x => navPick.add(x));
      else { navPick.has(f) ? navPick.delete(f) : navPick.add(f); navAnchor = f; }
      paintNav();
    }
    else if (f !== undefined) { navPick.clear(); navAnchor = f; return foldDir(f); }
    else if (tag) {
      const had = state.scope === 'tagged' && state.tags.has(tag);
      if (!add) state.tags.clear();
      add && had ? state.tags.delete(tag) : state.tags.add(tag);
      setScope('tagged');
    } else setScope(n);
    if (!navPick.size) leaveHome();
  });
  nav.addEventListener('keydown', treeKey);
  nav.addEventListener('contextmenu', e => {
    const id = e.target.closest('.nt')?.dataset.note;
    if (id) { e.preventDefault(); return openCtx(e.clientX, e.clientY, id, 'list'); }
    const tag = e.target.closest('[data-tag]')?.dataset.tag;
    if (tag) { e.preventDefault(); return tagMenu(e.clientX, e.clientY, tag); }
    const f = e.target.closest('[data-folder]')?.dataset.folder;
    if (!f || f === '/') return;
    e.preventDefault();
    dirMenu(e.clientX, e.clientY, f);
  });
  let dragF = null, dragN = null, spot = null;
  const dragNotes = (e, id) => { dragF = null; dragN = picked.has(id) ? [...picked] : [id]; e.dataTransfer.setData('text/x-natino-note', dragN.join(',')); };
  el.list.addEventListener('dragstart', e => {
    const row = e.target.closest('.row');
    if (row) dragNotes(e, row.dataset.id);
  });
  let over = null;
  const mark = b => { if (over !== b) { over?.classList.remove('drop'); (over = b)?.classList.add('drop'); } };
  const target = e => e.dataTransfer.types.includes('text/x-natino-note') && (x => x?.dataset.in ? treeRow('folder', x.dataset.in) : x)(e.target.closest('[data-in], [data-folder], [data-nav=archive], [data-nav=trash], [data-nav=pinned], [data-sec=pinned]')) || null;
  const markF = s => {
    spot?.el.classList.remove('drop', 'drop-before', 'drop-after');
    spot = s;
    s?.el.classList.add(s.top || s.where === 'into' ? 'drop' : 'drop-' + s.where);
  };
  const pinKey = r => r.dataset.id || (r.dataset.folder !== undefined ? state.pinDirs.includes(r.dataset.folder) && '/' + r.dataset.folder : r.dataset.in === undefined && r.dataset.note);
  // Where a drag would land among the pins: before or after one of them. The middle of a pinned folder still means into it.
  const pinSpot = e => {
    const r = e.target.closest('#nav-pinned .nv, #list .row.pinned'), by = r && pinKey(r), inList = !!r?.dataset.id;
    if (!by || (dragF && inList) || !(inList ? pinsHere() : pinList).includes(by)) return null;
    if (dragF ? by === '/' + dragF : dragN.includes(by)) return { el: r, by, where: 'self' };
    const b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height, edge = by[0] === '/' ? .28 : .5;
    if (y >= edge && y <= 1 - edge && edge < .5) return null;
    const where = y < edge ? 'before' : 'after';
    let at = r;
    if (where === 'after' && by[0] === '/') while (at.nextElementSibling && !pinKey(at.nextElementSibling)) at = at.nextElementSibling;
    return { el: at, by, where };
  };
  const fspot = e => {
    const p = pinSpot(e);
    if (p) return p;
    const head = e.target.closest('.nav-h'), sec = e.target.closest('[data-sec=pinned]'), on = e.target.closest('.nv[data-folder]');
    if (sec && !on) return state.pinDirs.includes(dragF) && !head ? null : { el: sec.querySelector('.nav-h'), top: true, pin: true };
    if (state.pinDirs.includes(dragF) && (head?.querySelector('[data-shut=folders]') || on?.dataset.folder === '/')) return { el: head || on, top: true, unpin: true };
    if (head?.querySelector('[data-shut=folders]') || e.target.closest('.nv[data-folder="/"]')) return parentOf(dragF) && parentOf(dragF) !== spaces.root() ? { el: head || e.target.closest('.nv'), top: true } : null;
    const r = e.target.closest('.nv[data-folder]'), f = r?.dataset.folder;
    if (!r || f === '/' || f === dragF || f.startsWith(dragF + '/')) return null;
    const b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height;
    const where = y < .28 ? 'before' : y > .72 ? 'after' : 'into';
    return { el: r, f, where };
  };
  nav.addEventListener('dragstart', e => {
    const id = e.target.closest?.('.nt')?.dataset.note;
    if (id) return dragNotes(e, id);
    const r = e.target.closest?.('.nv[data-folder]');
    if (!r || r.dataset.folder === '/') return;
    dragN = null;
    dragF = r.dataset.folder;
    e.dataTransfer.setData('text/x-natino-folder', dragF);
    e.dataTransfer.effectAllowed = 'move';
  });
  el.side.addEventListener('dragend', () => { dragF = dragN = null; markF(null); mark(null); });
  el.side.addEventListener('dragover', e => {
    if (dragF) { const s = fspot(e); if (s?.el !== spot?.el || s?.where !== spot?.where) markF(s); if (s) e.preventDefault(); return; }
    const s = dragN && pinSpot(e), b = s ? null : target(e);
    if (s?.el !== spot?.el || s?.where !== spot?.where) markF(s);
    mark(b);
    if (s || b) e.preventDefault();
  });
  el.side.addEventListener('dragleave', e => { if (!el.side.contains(e.relatedTarget)) { mark(null); markF(null); } });
  el.side.addEventListener('drop', e => {
    if (dragF) {
      const s = spot, f = dragF;
      markF(null);
      dragF = null;
      if (!s) return;
      e.preventDefault();
      if (s.by) return s.where !== 'self' && placePins(['/' + f], s.by, s.where === 'after');
      const base = spaces.root() ? spaces.root() + '/' : '';
      if (s.pin) return state.pinDirs.includes(f) ? placePins(['/' + f]) : pinDir(f);
      if (state.pinDirs.includes(f)) unpinDir(f);
      if (s.unpin) return;
      if (s.top) return relocate(f, base + leaf(f));
      if (s.where === 'into') { open.add(s.f); saveNav(); return relocate(f, s.f + '/' + leaf(f)); }
      const p = parentOf(s.f);
      return relocate(f, p === parentOf(f) ? f : (p ? p + '/' : '') + leaf(f), { of: s.f, after: s.where === 'after' });
    }
    const b = target(e), ids = e.dataTransfer.getData('text/x-natino-note').split(',').filter(Boolean);
    const s = dragN && spot;
    mark(null);
    markF(null);
    dragN = null;
    if (s && ids.length) { e.preventDefault(); return s.where !== 'self' && placePins(ids, s.by, s.where === 'after'); }
    if (!b || !ids.length) return;
    e.preventDefault();
    const n = b.dataset.nav || b.dataset.sec;
    if (n === 'trash') onCommand('delete-many', ids);
    else if (n === 'archive') archive(ids, true);
    else if (n === 'pinned' && b.dataset.sec && ids.some(id => store.notes.get(id)?.pinned)) placePins(ids);
    else if (n === 'pinned') {
      ids.forEach(id => store.update(id, { pinned: true }, { silent: true, keep: true }));
      refreshList();
      if (ids.includes(state.active)) loadActive();
    } else moveToFolder(ids, n === 'all' || b.dataset.folder === '/' ? spaces.root() : b.dataset.folder);
  });
}

export function openGraph() {
  commit();
  place($('graph'));
  graph.open(state.active, { open: id => openNote(id, { focus: true }), tag: filterTag, peek: openPeek, closed: () => { closePeek(); layerPop('graph'); } });
  layerPush('graph');
}

let peek = null;

export function openPeek(id) {
  const n = store.notes.get(id);
  if (!n || n.deleted) return;
  commit();
  closePeek();
  // It sits in the page it was opened from: the graph, or Tidy up.
  const host = $('tidy').hidden ? $('graph').querySelector('.gcard') : $('tidy').querySelector('.dlg');
  if ($('peek').parentNode !== host) host.append($('peek'));
  peek = { id, src: n.body, timer: 0 };
  paneHist.delete(el.peek);
  layerPush('peek', id);
  $('peek-title').textContent = n.title;
  $('peek').hidden = false;
  live.setSource(n.body, el.peek);
  el.peek.style.setProperty('--meta', JSON.stringify('Edited ' + edited(n.updated) + (n.folder ? ' in ' + n.folder : '')));
  untitled(el.peek, n);
  el.peek.parentElement.scrollTop = 0;
}

function commitPeek() {
  if (!peek) return;
  clearTimeout(peek.timer);
  peek.timer = 0;
  const n = store.notes.get(peek.id);
  if (!n || peek.src === n.body) return;
  store.update(n.id, { body: peek.src }, { silent: true });
  $('peek-title').textContent = n.title;
  if (n.id === loaded) el.editor.value = base = n.body;
  if (split?.id === n.id) split.src = split.base = n.body;
  paintTabs();
  refreshList();
}

export function closePeek(open = false) {
  if (!peek) return;
  commitPeek();
  const { id } = peek;
  peek = null;
  layerPop('peek');
  $('peek').hidden = true;
  live.setSource('', el.peek);
  if (id === loaded) loadActive();
  if (split?.id === id) loadSplit();
  if (open) { graph.close(); closeTidy(); openNote(id, { focus: true }); }
  else graph.refresh();
}

const hs = { id: null, list: [], i: 0 };
const cap = s => s[0].toUpperCase() + s.slice(1);
const stamp = ts => edited(ts) + (ts < dayStart() - 864e5 ? ', ' + clock(new Date(ts)) : '');

let railV = { id: null, n: 0 };
async function paintRailVersions(n, fresh = false) {
  const box = $('rail-versions');
  if (!state.rail || !n) return (box.innerHTML = '');
  if (!fresh && railV.id === n.id) return;
  const ticket = railV = { id: n.id };
  let vs = [];
  try { vs = (await history.versions(n.id, 8)).filter(v => !v.sealed); } catch (e) { console.error(e); }
  if (railV !== ticket) return;
  const cur = store.notes.get(n.id);
  if (!cur) return;
  const list = [{ body: cur.body, current: true }, ...vs].filter((v, i, a) => !i || v.body !== a[i - 1].body).slice(1);
  const w = [countWords(cur.body), ...list.map(v => countWords(v.body))];
  box.innerHTML = list.length
    ? list.slice(0, 3).map((v, i) => {
        const d = w[0] - w[i + 1];
        return `<button class="rv-row" data-v="${v.at}"><span>${escapeHtml(cap(ago(v.at)))}</span><i>${d ? `${d > 0 ? '+' : '−'}${num(Math.abs(d))} word${Math.abs(d) === 1 ? "" : "s"} since` : 'edited since'}</i></button>`;
      }).join('') + `<button class="rv-all" data-v="">${list.length > 3 ? 'All versions' : 'Open history'}</button>`
    : '<span class="none">No earlier versions yet — one is kept every few minutes while you edit.</span>';
}

export async function openHistory(id = state.active, at = null) {
  const n = store.notes.get(id);
  if (!n) return;
  commit();
  closeCtx();
  if (el.history.hidden) layerPush('history', id);
  hs.id = id;
  hs.list = [];
  place(el.history);
  el.history.hidden = false;
  el.history.classList.toggle('home', isPhone());
  $('h-title').textContent = 'Version history';
  $('h-note').textContent = n.title;
  $('h-list').innerHTML = '<span class="none">Loading…</span>';
  $('h-restore').hidden = true;
  live.setSource('', el.hdoc);
  let vs = [];
  try { vs = await history.versions(id); } catch (e) { console.error(e); }
  if (hs.id !== id || el.history.hidden) return;
  const sealed = vs.filter(v => v.sealed).length;
  hs.list = [{ at: n.updated, body: n.body, current: true }, ...vs.filter(v => !v.sealed)].filter((v, i, a) => !i || v.body !== a[i - 1].body);
  const w = hs.list.map(v => countWords(v.body));
  const vday = t => { const k = dayKey(t); return k === dayKey(Date.now()) ? 'Today' : k === dayKey(dayStartAt(-1)) ? 'Yesterday' : new Date(t).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }); };
  $('h-list').innerHTML = hs.list.map((v, i) => {
    const d = i < w.length - 1 ? w[i] - w[i + 1] : 0, lab = typeof v.label === 'string' && v.label;
    return `${!i || vday(v.at) !== vday(hs.list[i - 1].at) ? `<div class="vg">${vday(v.at)}</div>` : ''}<button class="dnav vr${v.current ? ' cur' : ''}${lab ? ' snap' : ''}" data-i="${i}"><span>${v.current ? 'Current' : clock(new Date(v.at))}${d ? `<em class="${d > 0 ? 'plus' : 'minus'}">${d > 0 ? '+' : '−'}${num(Math.abs(d))}</em>` : ''}</span><i>${
      v.current ? 'edited ' + escapeHtml(clock(new Date(v.at))) + ' · ' : ''}${lab ? escapeHtml(v.label) + ' · ' : ''}${num(w[i])} words</i></button>`;
  }).join('') + (hs.list.length < 2 ? '<span class="none">No earlier versions yet. One is kept every five minutes while you edit.</span>' : '')
    + (sealed ? `<span class="none">${sealed} older version${sealed === 1 ? '' : 's'} can’t be opened with this key.</span>` : '');
  const want = at ? hs.list.findIndex(v => v.at === at) : -1;
  if (want > 0) hs.diff = true;
  pickVersion(want > 0 ? want : hs.list.length > 1 ? 1 : 0);
  if (want > 0 && isPhone()) {
    el.history.classList.remove('home');
    $('h-title').textContent = cap(stamp(hs.list[want].at));
    layerPush('version');
  }
}

function pickVersion(i) {
  const v = hs.list[i];
  if (!v) return;
  hs.i = i;
  for (const b of $('h-list').querySelectorAll('[data-i]')) b.classList.toggle('on', +b.dataset.i === i);
  $('h-list').querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  $('h-when').textContent = v.current ? 'Current version' : 'Version from ' + stamp(v.at) + (typeof v.label === 'string' && v.label ? ' · ' + v.label : '');
  $('h-restore').hidden = !!v.current;
  live.setSource(v.body, el.hdoc);
  el.hdoc.style.setProperty('--meta', JSON.stringify(`${v.current ? 'Edited' : 'Saved'} ${stamp(v.at)}, ${num(countWords(v.body))} words`));
  el.hdoc.scrollTop = 0;
  paintChanges();
}

function paintChanges() {
  const v = hs.list[hs.i], prev = hs.list[hs.i + 1], box = $('h-diff');
  $('h-changes').setAttribute('aria-pressed', !!hs.diff);
  $('h-changes').classList.toggle('on', !!hs.diff);
  box.hidden = !hs.diff;
  el.hdoc.hidden = !!hs.diff;
  if (!hs.diff || !v) return;
  const words = s => s.split(/(\s+)/);
  const lines = s => s.map(l => escapeHtml(l)).join('\n');
  let html = '', add = 0, del = 0;
  const L = diff((prev?.body ?? '').split('\n'), v.body.split('\n'));
  L.forEach((g, k) => {
    if (g.t === '=') {
      const s = g.s, head = k ? s.slice(0, 3) : [], tail = k < L.length - 1 ? s.slice(-3) : [];
      html += s.length <= head.length + tail.length + 1 ? `<div class="d-eq">${lines(s)}</div>`
        : (head.length ? `<div class="d-eq">${lines(head)}</div>` : '') + `<div class="d-skip">${num(s.length - head.length - tail.length)} unchanged line${s.length - head.length - tail.length === 1 ? '' : 's'}</div>` + (tail.length ? `<div class="d-eq">${lines(tail)}</div>` : '');
      return;
    }
    if (g.t === '+' && L[k - 1]?.t === '-') return;
    const next = g.t === '-' && L[k + 1]?.t === '+' ? L[k + 1] : null;
    if (next) {
      html += '<div class="d-chg">' + diff(words(g.s.join('\n')), words(next.s.join('\n'))).map(w => {
        const t = escapeHtml(w.s.join(''));
        if (w.t === '=') return t;
        const n = w.s.filter(x => x.trim()).length;
        w.t === '+' ? (add += n) : (del += n);
        return w.t === '+' ? `<ins>${t}</ins>` : `<del>${t}</del>`;
      }).join('') + '</div>';
      return;
    }
    const n = g.s.join(' ').split(/\s+/).filter(Boolean).length;
    g.t === '+' ? (add += n) : (del += n);
    html += `<div class="${g.t === '+' ? 'd-add' : 'd-del'}">${lines(g.s)}</div>`;
  });
  box.innerHTML = `<div class="d-sum">${prev ? `Compared with the version before it · <ins>+${num(add)}</ins> <del>−${num(del)}</del> words` : 'The oldest version kept — everything in it is new'}</div>` + (add || del || !prev ? html : '<div class="d-skip">No changes to the text</div>');
  box.scrollTop = 0;
}

function versionsHome() {
  el.history.classList.add('home');
  $('h-title').textContent = 'Version history';
  layerPop('version');
}

const TASK = /^(\s*)[-*+]\s+\[([ xX])\]\s*(.*)$/;
export const editing = id => {
  const a = document.activeElement;
  return (id === loaded && (a === el.editor || el.live.contains(a))) || (id === split?.id && el.live2.contains(a)) || (id === peek?.id && el.peek.contains(a));
};

export function reloadNote(id) {
  if (id === loaded) loadActive();
  if (split?.id === id) loadSplit();
  if (peek?.id === id) { peek.src = store.notes.get(id).body; live.setSource(peek.src, el.peek, true); }
}
export const isTemplate = store.isTemplate;
export const dailyDir = () => [spaces.root(), state.dailyDir].filter(Boolean).join('/');
export const looseDaily = () => state.dailyDir ? store.live().filter(n => store.isDaily(n) && spaces.has(n) && n.folder !== dailyDir() && !isTemplate(n)) : [];
const tasksOf = n => {
  let fence = false;
  return n.body.split('\n').flatMap((l, line) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const m = !fence && TASK.exec(l);
    return m && m[3].trim() ? [{ line, done: m[2] !== ' ', text: m[3], depth: Math.min(4, m[1].replace(/\t/g, '  ').length >> 1) }] : [];
  });
};

const remindersOf = n => {
  if (!n.body.includes('@remind')) return [];
  let fence = false;
  return n.body.split('\n').flatMap((l, line) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    return !fence && !TASK.test(l) && REMIND.test(l.replace(/`[^`\n]*`/g, '')) ? [{ line, done: false, rem: true, depth: 0, text: l.replace(/^\s*(?:[-*+]\s+|\d{1,9}[.)]\s+|#{1,6}\s+|>\s*)/, '') }] : [];
  });
};
const asTask = l => TASK.test(l) ? l : l.replace(/^(\s*)(?:[-*+]\s+|\d{1,9}[.)]\s+)?/, '$1- [ ] ');

const INBOX = 'To-dos';
const REMIND = /@remind\s+(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?\s*/i;
const TD_VIEW = 'npplus.td-view', TD_VIEWS = ['mine', 'today', 'upcoming', 'all', 'done'];
let tdView = 'mine', tdMax = 300, tdOld = false, tdDone = false;
try { tdView = TD_VIEWS.find(v => v === localStorage.getItem(TD_VIEW)) || 'mine'; } catch {}
const tdSet = v => { tdView = v; tdMax = 300; try { localStorage.setItem(TD_VIEW, v); } catch {} };

const pageMark = () => {
  const up = o => !o.hidden && o.classList.contains('page');
  el.app.classList.toggle('tasks-page', up(el.todos));
  el.app.classList.toggle('tidy-page', up($('tidy')));
  $('nav').querySelector('[data-nav=tidy]').classList.toggle('on', !$('tidy').hidden);
};
const place = o => {
  const host = isMobile() ? document.body : el.main;
  if (o.parentNode !== host) host.append(o);
  o.classList.toggle('page', host === el.main);
  pageMark();
};
const leavePages = () => { el.todos.classList.contains('page') && closeTodos(); $('tidy').classList.contains('page') && closeTidy(); el.history.classList.contains('page') && closeHistory(); $('graph').classList.contains('page') && graph.close(); };
addEventListener('resize', () => { !el.todos.hidden && place(el.todos); !$('tidy').hidden && place($('tidy')); !el.history.hidden && place(el.history); !$('graph').hidden && place($('graph')); });

export function openTodos() {
  closeTidy();
  place(el.todos);
  el.todos.hidden = false;
  pageMark();
  navOn('due', true);
  layerPush('todos');
  paintTodos();
  if (!isMobile()) $('td-new').focus();
}

const todoNotes = () => store.live().filter(n => !isTemplate(n) && spaces.has(n) && !store.meta(n).archived && !n.tags.includes('test-note'));
const inboxNote = () => {
  const mine = store.live().filter(n => !isTemplate(n) && spaces.has(n)), n = mine.find(x => store.meta(x).todo) || mine.find(x => x.title === INBOX);
  if (n && !store.meta(n).todo && !isLocked(n.id)) queueMicrotask(() => store.notes.get(n.id) && !store.meta(store.notes.get(n.id)).todo && store.setMeta(n.id, { todo: true, archived: false }));
  return n;
};
export const openTodoPage = () => { tdSet('mine'); el.todos.hidden ? openTodos() : paintTodos(); };
const openTodoNote = () => { const n = inboxNote() || (addTodo(''), inboxNote()); if (n) { closeTodos(); openNote(n.id); } };

let onCapture = () => {};
export const setCaptureHandler = fn => (onCapture = fn);
const CAP_DEST = 'npplus.capture-dest';

export function openCapture(prefill = '') {
  closePalette();
  const box = $('capture');
  let dest = 'new';
  try { dest = localStorage.getItem(CAP_DEST) || 'new'; } catch {}
  for (const b of $('cap-dest').children) b.classList.toggle('on', b.dataset.dest === dest);
  if (!prefill) try { prefill = localStorage.getItem(CAP_DRAFT) || ''; } catch {}
  $('cap-text').value = prefill;
  box.hidden = false;
  layerPush('capture');
  requestAnimationFrame(() => { $('cap-text').focus(); $('cap-text').setSelectionRange(prefill.length, prefill.length); });
}

const CAP_DRAFT = 'npplus.capture-draft';
const draft = t => { try { t ? localStorage.setItem(CAP_DRAFT, t) : localStorage.removeItem(CAP_DRAFT); } catch {} };

function closeCapture(saved = false) {
  if ($('capture').hidden) return;
  const text = $('cap-text').value.trim();
  $('capture').hidden = true;
  $('cap-text').blur();
  layerPop('capture');
  if (saved) return;
  draft(text);
  if (text) toast('Kept as a draft for next time', 5000, { label: 'Discard', run: () => draft('') });
}

function saveCapture() {
  const text = $('cap-text').value.replace(/\s+$/, '');
  const dest = $('cap-dest').querySelector('.on')?.dataset.dest || 'new';
  draft(text.trim());
  closeCapture(true);
  if (!text.trim()) return;
  try { localStorage.setItem(CAP_DEST, dest); } catch {}
  if (dest === 'inbox') {
    const items = text.split('\n').map(l => l.replace(/^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)/, '').trim()).filter(Boolean);
    items.forEach(addTodo);
    draft('');
    return toast(items.length === 1 ? 'Added to To-dos' : `Added ${num(items.length)} to-dos`, 4000, { label: 'Open', run: openTodoPage });
  }
  if (dest !== 'note') { draft(''); return onCapture(dest, text); }
  openPicker('Add to which note?', store.live().filter(n => !isTemplate(n) && !isLocked(n.id)).sort((a, b) => b.updated - a.updated).slice(0, 300)
    .map(n => ({ ico: 'note', label: n.title, sub: fmt(n.updated), run: () => { draft(''); onCapture('note', text, n.id); } })));
}

function bindCapture() {
  $('cap-cancel').onclick = () => closeCapture();
  $('cap-save').onclick = saveCapture;
  $('cap-dest').onclick = e => { const b = e.target.closest('[data-dest]'); if (b) for (const x of $('cap-dest').children) x.classList.toggle('on', x === b); $('cap-text').focus(); };
  $('cap-text').addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveCapture(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCapture(); }
  });
}

const todoText = text => {
  text = remind.fixAt(text.replace(/\s+/g, ' ').trim()).replace(/@remind\s+(.+)$/i, (m, p) => { const r = remind.phrase(p, Date.now(), { past: true }); return r ? (r.rest ? r.rest + ' ' : '') + '@remind ' + remind.stamp(r.at) : m; });
  const said = text && !/@(remind|every)\b/i.test(text) && remind.find(text);
  return said ? `${said.text || 'Reminder'} @remind ${remind.stamp(said.at)}` : text;
};
function addTodo(text) {
  text = todoText(text);
  let n = inboxNote();
  if (!text) { if (!n) store.setMeta(store.create({ body: `# ${INBOX}\n\n- [ ] ` }).id, { todo: true }); return; }
  if (n && (n.id === loaded || n.id === split?.id)) commit();
  n = n && store.notes.get(n.id);
  if (n && isLocked(n.id)) return toast(`“${INBOX}” is locked`);
  if (n) store.update(n.id, { body: n.body.replace(/\s*$/, '') + '\n- [ ] ' + text });
  else { n = store.create({ body: `# ${INBOX}\n\n- [ ] ${text}` }); store.setMeta(n.id, { todo: true }); }
  if (n.id === loaded || n.id === split?.id) reload();
  refreshList();
  paintTodos();
}

// Tidy up: what is out of place, with a suggestion for each, so a messy library can be sorted in a few clicks. js/tidy.js decides, this shows and does it.
const TY_SKIP = 'npplus.tidy-skip', TY_CAP = 6, YEAR = 365 * 864e5;
let tySkip = new Set(), ty = null;
try { tySkip = new Set([].concat(JSON.parse(localStorage.getItem(TY_SKIP)) || []).filter(x => typeof x === 'string')); } catch {}
const saveTySkip = () => { try { localStorage.setItem(TY_SKIP, JSON.stringify([...tySkip].slice(-2000))); } catch {} };
const wordsIn = n => search.wordsOf(n.id);

// Where a note could go, for the Move menus: folders holding notes like it, best first.
let learned = { at: 0 };
function likely(id, max = 2) {
  const n = store.notes.get(id);
  if (!n || isTemplate(n)) return [];
  if (Date.now() - learned.at > 15000 || learned.root !== spaces.root()) learned = { at: Date.now(), root: spaces.root(), model: tidy.learn(sortable().filter(x => x.folder !== spaces.root()), wordsIn) };
  return tidy.rank(n, learned.model, wordsIn).filter(x => x.points >= 1.3 && x.folder !== n.folder).slice(0, max).map(x => x.folder);
}
const sortable = () => store.live().filter(n => { const m = store.meta(n); return !isTemplate(n) && spaces.has(n) && !m.archived && !m.todo; });

function tidyPlan() {
  const base = spaces.root(), all = sortable(), mine = all.filter(n => !isLocked(n.id)), now = Date.now(), skip = (k, n) => tySkip.has(k + ':' + n.id);
  if (!ty.model || ty.cost < 200) {
    const t0 = performance.now();
    ty.model = tidy.learn(all.filter(n => n.folder !== base && !store.isDaily(n)), wordsIn);
    ty.picks = new Map();
    ty.cost = performance.now() - t0;
  }
  const pick = n => { const had = ty.picks.get(n.id); if (had?.at === n.updated) return had.to; const to = tidy.suggest(n, ty.model, wordsIn); ty.picks.set(n.id, { at: n.updated, to }); return to; };
  const copies = copySets().filter(g => spaces.has(g.into)), twins = new Set(copies.flatMap(g => [g.into, ...g.rest]).map(n => n.id));
  const thin = mine.filter(n => !n.pinned && !twins.has(n.id) && now - n.updated > 864e5 && tidy.thin(n) && !skip('t', n)), bare = new Set(thin.map(n => n.id));
  const groups = new Map(), rest = [], put = (f, n, why, made) => (groups.get(f) || groups.set(f, { folder: f, made, notes: [] }).get(f)).notes.push({ n, why });
  if (state.dailyDir) for (const n of looseDaily()) if (!isLocked(n.id) && !store.meta(n).archived && !skip('f', n)) put(dailyDir(), n, ['daily note'], !allFolders().some(([f]) => f === dailyDir()));
  for (const n of mine) {
    if (n.folder !== base || store.isDaily(n) || twins.has(n.id) || bare.has(n.id) || skip('f', n)) continue;
    const to = pick(n);
    to ? put(to.folder, n, to.why) : rest.push(n);
  }
  const made = tidy.gather(rest, allFolders().map(([f]) => f)), homed = new Set(made.flatMap(g => g.notes));
  for (const g of made) for (const n of g.notes) put((base ? base + '/' : '') + (ty.names.get(g.folder) || g.folder), n, [], g.folder);
  const filing = new Set([...groups.values()].flatMap(g => g.notes.map(x => x.n.id)));
  const old = mine.filter(n => now - n.updated > YEAR && !n.pinned && !filing.has(n.id) && !bare.has(n.id) && !twins.has(n.id) && !store.isDaily(n) && !skip('o', n) && !store.backlinks(n.id).length).sort((a, b) => a.updated - b.updated), aged = new Set(old);
  return {
    groups: [...groups.values()].sort((a, b) => b.notes.length - a.notes.length), copies, thin, old,
    lost: rest.filter(n => !homed.has(n) && !aged.has(n)).sort((a, b) => b.updated - a.updated),
    tags: tidy.sameTags(store.tagCounts()).map(l => ({ key: 'g:' + l.map(x => x[0]).sort().join(','), l })).filter(g => !tySkip.has(g.key)),
  };
}

function paintTidy() {
  if ($('tidy').hidden) return;
  const p = ty.plan = tidyPlan(), box = $('ty-list'), top = box.scrollTop, s = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
  const act = (k, ico, title) => `<button type="button" class="ty-b" data-do="${k}" title="${title}" aria-label="${title}">${ICON[ico]}</button>`;
  const row = (n, why, acts) => `<div class="ty-row" data-id="${n.id}"><button type="button" class="ty-t" data-do="look" title="${escapeAttr(excerpt(n).slice(0, 200) || 'No more text')}">${n.icon ? n.icon + ' ' : ''}${escapeHtml(n.title)}</button><span class="ty-why">${escapeHtml(why)}</span>${acts}</div>`;
  // Long lists show a few rows until asked; the button acts on all of them, so it says how many.
  const list = (key, rows) => { const all = ty.open.has(key), cut = rows.length > TY_CAP + 1 && !all; return (cut ? rows.slice(0, TY_CAP) : rows).join('') + (cut ? `<button type="button" class="ty-more" data-do="more" data-key="${escapeAttr(key)}">Show ${num(rows.length - TY_CAP)} more</button>` : ''); };
  const sec = (title, note, btn, body) => `<section class="ty-sec"><div class="ty-h"><div><h4>${title}</h4><p>${note}</p></div>${btn}</div>${body}</section>`;
  const btn = (k, label, pri) => `<button type="button" class="btn${pri ? ' pri' : ''}" data-do="${k}">${label}</button>`;
  const nFile = p.groups.reduce((t, g) => t + g.notes.length, 0), out = [];
  if (p.groups.length) out.push(sec('Put into folders', 'Matched by what is already in each folder. Nothing moves until you say so.', btn('file-all', `Move ${nFile === 1 ? 'it' : `all ${num(nFile)}`}`, true),
    p.groups.map((g, i) => `<div class="ty-grp" data-g="${i}"><div class="ty-gh">${FOLDER}<b>${escapeHtml(spaces.rel(g.folder).replaceAll('/', ' / '))}</b>${g.made ? '<em>New folder</em>' : ''}<i>${num(g.notes.length)}</i>${typeof g.made === 'string' ? act('name', 'pencil', 'Change the folder’s name') : ''}<button type="button" class="linkbtn" data-do="file">Move ${num(g.notes.length)}</button></div>${
      list('f:' + g.folder, g.notes.map(({ n, why }) => row(n, why.join(', '), act('to', 'folder', 'Pick another folder') + act('keep-f', 'x', 'Leave it where it is'))))}</div>`).join('')));
  if (p.copies.length) out.push(sec('Merge copies', `${s(p.copies.length, 'note has', 'notes have')} more than one copy.`, btn('copies', 'Review and merge…'),
    list('copies', p.copies.map(g => row(g.into, `${num(g.rest.length + 1)} copies, ${g.same ? 'same text' : 'text differs'}`, '')))));
  if (p.tags.length) out.push(sec('Join tags that mean the same', 'Pick the spelling to keep.', p.tags.length > 1 ? btn('tags-all', `Join all ${num(p.tags.length)}`) : '',
    p.tags.map((g, i) => { const keep = ty.keep.get(g.key) || g.l[0][0]; return `<div class="ty-row ty-tags" data-g="${i}"><div>${g.l.map(([t, c]) => `<button type="button" class="${t === keep ? 'on' : ''}" aria-pressed="${t === keep}" data-do="keep-tag" data-tag="${escapeAttr(t)}" style="--h:${hue(t)}">#${escapeHtml(t)}<i>${num(c)}</i></button>`).join('')}</div><button type="button" class="linkbtn" data-do="tags">Join as #${escapeHtml(keep)}</button>${act('skip-tag', 'x', 'They are different tags')}</div>`; }).join('')));
  if (p.thin.length) out.push(sec('Clear out scraps', 'Three words or fewer, untouched since yesterday.', btn('trash-all', `Move ${p.thin.length === 1 ? 'it' : `all ${num(p.thin.length)}`} to trash`),
    list('thin', p.thin.map(n => row(n, 'Edited ' + edited(n.updated), act('trash', 'trash', 'Move to trash') + act('keep-t', 'x', 'Keep it'))))));
  if (p.old.length) out.push(sec('Archive what you have stopped using', 'Not edited in over a year, and no note links to them. Archived notes stay searchable with is:archived.', btn('archive-all', `Archive ${p.old.length === 1 ? 'it' : `all ${num(p.old.length)}`}`),
    list('old', p.old.map(n => row(n, `Edited ${fmt(n.updated)}`, act('archive', 'archive', 'Archive') + act('keep-o', 'x', 'Keep it in your notes'))))));
  if (p.lost.length) out.push(sec('No obvious home', 'File these yourself. The more you file, the better the suggestions get.', btn('show-lost', 'Show them in the list'),
    list('lost', p.lost.map(n => row(n, 'Edited ' + edited(n.updated), act('to', 'folder', 'Move to a folder') + act('keep-f', 'x', 'Leave it where it is'))))));
  const left = nFile + p.copies.length + p.tags.length + p.thin.length + p.old.length;
  $('ty-count').textContent = left ? s(left, 'suggestion') : '';
  box.innerHTML = (left ? '' : `<div class="ty-done">${ICON.select}<b>All tidy</b><p>${p.lost.length ? 'Nothing else to suggest right now.' : 'Every note has its place.'}</p></div>`) + out.join('')
    + (tySkip.size ? `<button type="button" class="ty-more ty-reset" data-do="reset">Suggest the ${num(tySkip.size)} you left alone again</button>` : '');
  box.scrollTop = top;
}

export function openTidy() {
  closeTodos();
  commit();
  ty = { model: null, cost: 0, picks: new Map(), names: new Map(), keep: new Map(), open: new Set(), plan: null };
  place($('tidy'));
  $('tidy').hidden = false;
  pageMark();
  layerPush('tidy');
  paintTidy();
  $('ty-list').scrollTop = 0;
  paintMnav();
}

function closeTidy() {
  if ($('tidy').hidden) return;
  closePeek();
  $('tidy').hidden = true;
  ty = null;
  pageMark();
  layerPop('tidy');
  paintMnav();
}

// Each [from, to]: a note holding both spellings loses one, the rest are renamed.
async function joinTags(pairs) {
  commit();
  const done = [], hit = store.live().filter(n => pairs.some(([a]) => n.tags.includes(a))).length;
  if (hit > 20) await bulkSnapshot(`Before joining tags in ${num(hit)} notes`);
  for (const [from, to] of pairs) {
    for (const n of store.live()) if (n.tags.includes(from) && n.tags.includes(to)) { const d = store.untag(n.id, from); if (d) done.push(d); }
    done.push(...store.retag(from, to));
    if (state.tags.delete(from)) state.tags.add(to);
  }
  const ids = new Set(done.map(d => d.id));
  ids.forEach(reloadNote);
  refreshList();
  if (!done.length) return toast('Those tags are only in code, links or locked notes');
  const to = [...new Set(pairs.map(p => p[1]))];
  toast(`Joined ${to.length === 1 ? `as #${to[0]}` : `${num(to.length)} sets of tags`} in ${num(ids.size)} note${ids.size === 1 ? '' : 's'}`, 8000, { label: 'Undo', run: () => {
    commit();
    const kept = new Set();
    for (const d of done.reverse()) { const n = store.notes.get(d.id); if (n && !n.deleted && n.body === d.body) store.update(d.id, { body: d.was }); else kept.add(d.id); }
    ids.forEach(reloadNote);
    refreshList();
    toast(kept.size ? `Undone, except ${num(kept.size)} note${kept.size === 1 ? '' : 's'} changed since` : 'Tags are back as they were');
  } });
}

async function tidyAct(b) {
  const p = ty.plan, k = b.dataset.do, id = b.closest('[data-id]')?.dataset.id, g = +b.closest('[data-g]')?.dataset.g;
  const leave = key => { tySkip.add(key); saveTySkip(); paintTidy(); }, moves = g => g.notes.map(({ n }) => [n.id, g.folder]);
  const joins = g => { const keep = ty.keep.get(g.key) || g.l[0][0]; return g.l.filter(([t]) => t !== keep).map(([t]) => [t, keep]); };
  if (k === 'look') return openPeek(id);
  if (k === 'more') { ty.open.add(b.dataset.key); return paintTidy(); }
  if (k === 'reset') { tySkip.clear(); saveTySkip(); return paintTidy(); }
  if (k.startsWith('keep-') && id) return leave(`${k.slice(5)}:${id}`);
  if (k === 'skip-tag') return leave(p.tags[g].key);
  if (k === 'keep-tag') { ty.keep.set(p.tags[g].key, b.dataset.tag); return paintTidy(); }
  if (k === 'to') return pickFolder([id], b);
  if (k === 'name') {
    const made = p.groups[g].made, name = await modal({ title: 'Name the new folder', value: ty.names.get(made) || made, ok: 'Save' }), f = name && store.folderOf(name);
    if (f && ty) { ty.names.set(made, f); paintTidy(); }
    return;
  }
  if (k === 'file') return moveNotes(moves(p.groups[g]));
  if (k === 'file-all') return moveNotes(p.groups.flatMap(moves));
  if (k === 'tags') return joinTags(joins(p.tags[g]));
  if (k === 'tags-all') return joinTags(p.tags.flatMap(joins));
  if (k === 'copies') return onCommand('merge-copies');
  if (k === 'trash') return onCommand('delete-many', [id]);
  if (k === 'trash-all') return onCommand('delete-many', p.thin.map(n => n.id));
  if (k === 'archive') return archive([id], true);
  if (k === 'archive-all') { const ids = p.old.map(n => n.id); if (ids.length > 20) await bulkSnapshot(`Before archiving ${num(ids.length)} notes`); return archive(ids, true); }
  if (k === 'show-lost') { closeTidy(); settled(() => showSearch('is:unfiled')); }
}

function closeTodos() {
  if (el.todos.hidden) return;
  el.todos.hidden = true;
  pageMark();
  navOn('due', false);
  layerPop('todos');
}

const dayStartAt = (d = 0) => { const t = new Date(); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + d); return +t; };
const atOf = text => { const m = REMIND.exec(text); return m ? +new Date(+m[1], m[2] - 1, +m[3], m[4] ? +m[4] : 9, m[5] ? +m[5] : 0) : 0; };
const PHRASE = /@remind[^\S\n]+([^\n@#]*[^\s@#])/i;
const PINNED = /(?:^|\s)@pin\b/i, PINS = /(?:^|\s)@pin\b/gi;
const tasksIn = (notes, keep = () => true) => {
  const inbox = inboxNote()?.id;
  return notes.flatMap(n => [...tasksOf(n), ...remindersOf(n)].flatMap(t => {
    const ev = remind.EVERY.exec(t.text), ph = !REMIND.test(t.text) && PHRASE.exec(t.text), soft = ph && remind.phrase(ph[1], Date.now(), { past: true })?.at;
    const r = { ...t, n, at: atOf(t.text) || soft || 0, bad: ph && !soft ? ph[1] : '', inbox: n.id === inbox, pin: PINNED.test(t.text), every: ev && remind.every(ev[1])?.label, text: t.text.replace(REMIND, ' ').replace(ph ? ph[0] : remind.EVERY, ' ').replace(remind.EVERY, ' ').replace(PINS, ' ').replace(/\s+/g, ' ').trim() };
    return keep(r) ? [r] : [];
  }));
};
const REPEAT = ICON.repeat;
const soonLabel = at => {
  const d = Math.round((new Date(at).setHours(0, 0, 0, 0) - dayStartAt()) / 864e5);
  return d < 0 ? (d === -1 ? 'Yesterday' : `${-d} days late`) : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `In ${d} days`;
};
const dueTasks = () => { const inbox = inboxNote()?.id; return tasksIn(todoNotes().filter(n => n.id === inbox || n.body.includes('@remind')), t => t.at || t.inbox); };
const dupKey = t => `${t.text.toLowerCase().replace(/\s+/g, ' ')}\n${t.at ? dayKey(t.at) : ''}\n${t.every || ''}`;
const dedupe = (list, rank = () => 0) => {
  const g = new Map();
  for (const t of list) g.has(dupKey(t)) ? g.get(dupKey(t)).push(t) : g.set(dupKey(t), [t]);
  return [...g.values()].map(ts => { const best = ts.reduce((a, b) => rank(b) > rank(a) || rank(b) === rank(a) && b.n.updated > a.n.updated ? b : a); best.also = ts.filter(t => t !== best); return best; });
};
const alsoAttr = t => t.also?.length ? ` data-also="${t.also.map(c => c.n.id + ':' + c.line).join(' ')}"` : '';
const alsoOf = e => (e.dataset.also || '').split(' ').filter(Boolean).map(c => [c.split(':')[0], +c.split(':')[1]]);
export const dueCount = () => { const ib = inboxNote(), end = dayStartAt(1); return ib ? dedupe(tasksIn([ib], t => !t.done && !(t.at >= end))).length : 0; };

let tc = null;
function paintTdCal() {
  const box = $('td-cal');
  box.hidden = !el.todos.classList.contains('page');
  if (box.hidden) return;
  if (!tc) { const t = new Date(); tc = { y: t.getFullYear(), m: t.getMonth(), day: dayStartAt() }; }
  const by = calDays(), now = Date.now(), today = dayKey(now), ws = weekStart(), first = new Date(tc.y, tc.m, 1), lead = (first.getDay() - ws + 7) % 7;
  const weeks = Math.ceil((lead + new Date(tc.y, tc.m + 1, 0).getDate()) / 7);
  let grid = [...Array(7)].map((_, i) => `<span class="tc-wd">${new Date(2024, 0, 7 + ws + i).toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2)}</span>`).join('');
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(tc.y, tc.m, 1 - lead + i), key = dayKey(+d), x = by.get(key), open = x ? x.due.filter(t => !t.done) : [];
    grid += `<button class="tc-d${d.getMonth() !== tc.m ? ' out' : ''}${key === today ? ' today' : ''}${+d === tc.day ? ' on' : ''}" data-day="${+d}" aria-label="${escapeAttr(d.toDateString())}"><span>${d.getDate()}</span><span class="tc-dots">${open.length ? `<i class="a${open.some(t => t.at < now) ? ' late' : ''}"></i>` : ''}${x && x.made.length + x.edited.length ? '<i></i>' : ''}</span></button>`;
  }
  const x = by.get(dayKey(tc.day)) || { made: [], edited: [], due: [] }, day = new Date(tc.day), due = x.due.sort((a, b) => a.at - b.at);
  const notes = [...new Map([...x.made, ...x.edited].map(n => [n.id, n])).values()].sort((a, b) => b.updated - a.updated).slice(0, 6);
  box.innerHTML = `<div class="tc-h"><h2>${first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2><button class="btn sm ghost" data-tc="today">Today</button><button class="ibtn" data-tc="-1" aria-label="Previous month">${ICON.chevleft}</button><button class="ibtn" data-tc="1" aria-label="Next month">${ICON.chevright}</button></div>
    <div class="tc-grid">${grid}</div>
    <div class="tc-key"><span><i class="a"></i>Reminder</span><span><i></i>Note edited</span></div>
    <section class="tc-day"><h3>${day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h3><p class="tc-mute">${due.length ? `${due.length} reminder${due.length === 1 ? '' : 's'}` : 'No reminders'}</p>
    ${due.map(t => `<button class="tc-r${t.done ? ' done' : ''}${!t.done && t.at < now ? ' late' : ''}" data-open="${t.n.id}" data-line="${t.line}"><span class="t">${clock(new Date(t.at))}</span><span class="w"><span>${escapeHtml(plainTask(t.text) || 'Empty to-do')}</span><small>${escapeHtml(t.n.title)}</small></span></button>`).join('')}
    <h4>Notes</h4>${notes.map(n => `<button class="tc-r" data-open="${n.id}"><span class="t">${clock(new Date(n.updated))}</span><span class="w"><span>${escapeHtml(n.title || 'Untitled')}</span><small>${escapeHtml(n.folder || 'No folder')}</small></span></button>`).join('') || '<p class="tc-mute">Nothing written on this day yet.</p>'}
    <button class="btn sm" data-tc="cal">Open in Calendar</button></section>`;
}

function paintTodos() {
  paintTdCal();
  const q = $('td-q').value.trim().toLowerCase(), now = Date.now(), today = dayStartAt(), tomorrow = dayStartAt(1);
  const all = tasksIn(todoNotes().filter(n => n.body.includes('[') || n.body.includes('@remind')), t => !q || t.text.toLowerCase().includes(q) || t.n.title.toLowerCase().includes(q));
  const stale = t => t.at ? t.at < dayStartAt(-14) : !t.inbox && store.isDaily(t.n) && (t.n.created || t.n.updated) < dayStartAt(-7);
  const rank = t => (t.at ? 4 : 0) + (t.inbox ? 2 : 0) + (stale(t) ? 0 : 1);
  const reps = new Set(dedupe(all.filter(t => !t.done), rank));
  const kept = all.filter(t => reps.has(t)), old = kept.filter(stale);
  const open = tdOld ? kept : kept.filter(t => !stale(t));
  const sets = { mine: all.filter(t => t.inbox && !t.done), today: open.filter(t => t.at ? t.at < tomorrow : t.inbox), upcoming: open.filter(t => t.at >= tomorrow), all: open, done: all.filter(t => t.done) };
  for (const b of $('td-seg').children) { b.classList.toggle('on', b.dataset.v === tdView); b.querySelector('i').textContent = b.dataset.v !== 'done' && sets[b.dataset.v].filter(t => t.inbox).length || ''; }
  const mine = sets.today.filter(t => t.inbox), late = mine.filter(t => t.at && t.at < today).length;
  $('td-count').textContent = [late && `${num(late)} overdue`, mine.length && `${num(mine.length)} to do`].filter(Boolean).join(', ');
  const plain = t => escapeHtml(t.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b || a).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|~~|==|`)/g, '')) || '<i class="td-blank">Empty to-do</i>';
  const when = at => new Date(at).toLocaleString('en-US', tdView === 'upcoming' || at >= today && at < tomorrow ? { hour: 'numeric', minute: '2-digit' } : at >= today && at < dayStartAt(7) ? { weekday: 'short', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const byNote = tdView === 'all' || tdView === 'done';
  const chip = t => t.bad ? `<button class="td-date set bad" data-date="${t.n.id}" data-line="${t.line}" title="Couldn’t read “${escapeAttr(t.bad)}” as a date. Pick one">Fix date</button>` : `<button class="td-date${t.at ? ' set' : ''}${t.at && t.at < now && !t.done ? ' late' : ''}" data-date="${t.n.id}" data-line="${t.line}" title="${t.at ? 'Change date' : 'Set a date'}">${t.at ? escapeHtml(when(t.at)) : ICON.cal}</button>`;
  const rep = t => t.every ? `<i class="td-rep" title="Repeats ${escapeAttr(t.every)}">${REPEAT}</i>` : '';
  $('td-page').hidden = tdView !== 'mine';
  el.todos.classList.toggle('td-mine', tdView === 'mine');
  if (tdView === 'mine') {
    const pins = [...sets.mine, ...open.filter(t => !t.inbox)].filter(t => t.pin).sort((a, b) => (a.at || Infinity) - (b.at || Infinity) || b.inbox - a.inbox || a.line - b.line);
    const mine = sets.mine.filter(t => !t.pin), dated = mine.filter(t => t.at).sort((a, b) => a.at - b.at), dn = all.filter(t => t.inbox && t.done);
    const row = t => `<div class="td-row my${t.done ? ' done' : ''}${t.pin ? ' pinned' : ''}" style="--d:${t.pin ? 0 : t.depth}"><input type="checkbox" data-id="${t.n.id}" data-line="${t.line}"${alsoAttr(t)}${t.done ? ' checked' : ''} aria-label="Done"><button class="td-text" data-edit="${t.n.id}" data-line="${t.line}" title="Edit">${plain(t.text)}${rep(t)}${t.pin && !t.inbox ? `<span class="td-from">${escapeHtml(t.n.title)}</span>` : ''}</button>${
      t.done ? '' : `<button class="td-pin${t.pin ? ' on' : ''}" data-pin="${t.n.id}" data-line="${t.line}" title="${t.pin ? 'Unpin' : 'Pin to the top'}" aria-label="${t.pin ? 'Unpin' : 'Pin'}" aria-pressed="${t.pin}">${ICON.star}</button>`}${t.done && !t.at ? '' : chip(t)}${t.inbox
      ? `<button class="td-del" data-del="${t.line}" title="Delete" aria-label="Delete">${ICON.trash}</button>`
      : `<button class="td-del td-go" data-open="${t.n.id}" data-line="${t.line}" title="Open in “${escapeAttr(t.n.title)}”" aria-label="Open in note">${ICON.go}</button>`}</div>`;
    const grp = (title, rows, cls = '', id) => rows.length ? `<section class="td-grp${cls}">${id ? `<button class="td-note" data-open="${id}">` : '<div class="td-note td-head">'}${escapeHtml(title)}<i>${rows.length}</i>${id ? '</button>' : '</div>'}${rows.map(row).join('')}</section>` : '';
    const g = new Map();
    for (const t of open.filter(t => !t.inbox && !t.pin)) g.has(t.n) ? g.get(t.n).push(t) : g.set(t.n, [t]);
    let left = tdMax, rest = 0;
    const fit = [...g].sort(([a], [b]) => b.updated - a.updated).filter(([, ts]) => { const ok = left > 0; left -= ts.length; if (!ok) rest += ts.length; return ok; });
    const elsewhere = fit.map(([n, ts]) => grp(n.title, ts.sort((a, b) => (a.at || Infinity) - (b.at || Infinity) || a.line - b.line), ' other', n.id)).join('');
    $('td-list').innerHTML = grp('Pinned', pins, ' pins') + (mine.length || pins.length ? grp('Today', dated.filter(t => t.at < tomorrow)) + grp('Upcoming', dated.filter(t => t.at >= tomorrow)) + grp('Anytime', mine.filter(t => !t.at))
      : `<div class="td-empty">${q ? 'No to-dos match.' : 'Your list is clear. Add something above, and put a time in it, like <code>call mom tomorrow 5pm</code>, to be reminded.'}</div>`)
      + (dn.length ? `<button class="td-more" data-td-done>${tdDone ? 'Hide' : 'Show'} ${num(dn.length)} done</button>${tdDone ? grp('Done', dn) : ''}` : '')
      + (elsewhere && `<h4 class="td-split">In your notes</h4>${elsewhere}`)
      + (rest ? `<button class="td-more" data-more>Show ${num(Math.min(300, rest))} more</button>` : '');
    return;
  }
  let left = tdMax;
  const row = t => left-- > 0 ? `<div class="td-row${t.done ? ' done' : ''}" style="--d:${t.depth}"><input type="checkbox" data-id="${t.n.id}" data-line="${t.line}"${alsoAttr(t)}${t.done ? ' checked' : ''} aria-label="Done"><button class="td-text" data-open="${t.n.id}" data-line="${t.line}">${plain(t.text)}${rep(t)}${
    t.also?.length ? `<i class="td-dup" title="Also in ${escapeAttr([...new Set(t.also.map(c => c.n.title))].join(', '))}. Ticking it here ticks every copy.">×${t.also.length + 1}</i>` : ''}${
    byNote || t.inbox ? '' : `<span class="td-from">${escapeHtml(t.n.title)}</span>`}</button>${t.done && !t.at ? '' : chip(t)}</div>` : '';
  const sec = (title, rows, cls = '', open, count = false) => rows.length ? `<section class="td-grp${cls}">${open ? `<button class="td-note" data-open="${open}">` : '<div class="td-note td-head">'}${escapeHtml(title)}${count ? `<i>${rows.length}</i>` : ''}${open ? '</button>' : '</div>'}${rows.map(row).join('')}</section>` : '';
  const ib = inboxNote()?.id, MY = 'My to-dos';
  const notes = list => {
    const g = new Map();
    for (const t of list) g.has(t.n) ? g.get(t.n).push(t) : g.set(t.n, [t]);
    return [...g].sort(([a], [b]) => (b.id === ib) - (a.id === ib) || b.updated - a.updated).map(([n, ts]) => n.id === ib ? sec(MY, ts, ' mine', n.id, true) : sec(n.title, ts, '', n.id)).join('');
  };
  const days = list => {
    const g = new Map();
    for (const t of list.sort((a, b) => a.at - b.at)) { const d = new Date(t.at).setHours(0, 0, 0, 0); g.has(d) ? g.get(d).push(t) : g.set(d, [t]); }
    return [...g].map(([d, ts]) => sec(d === tomorrow ? 'Tomorrow' : new Date(d).toLocaleDateString('en-US', d < dayStartAt(7) ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' }), ts)).join('');
  };
  const list = sets[tdView], dated = list.filter(t => t.at).sort((a, b) => a.at - b.at);
  const empty = { today: `Nothing due today. ${docked() ? 'Tap' : 'Click'} the calendar next to any to-do to give it a date, or add one above with <code>@remind friday 9am</code>.`, upcoming: 'Nothing scheduled after today.', all: 'No open to-dos. Any <code>- [ ]</code> line in any note shows up here.', done: 'Nothing ticked off yet.' };
  $('td-list').innerHTML = !list.length ? `<div class="td-empty">${q ? 'No to-dos match.' : empty[tdView]}</div>`
    : (tdView === 'today' ? (sec(MY, [...dated.filter(t => t.inbox), ...list.filter(t => t.inbox && !t.at)], ' mine', ib, true) || `<section class="td-grp mine"><button class="td-note" data-td-page>${MY}</button><p class="td-clear">Your list is clear. Add one above.</p></section>`)
      + sec('Overdue in your notes', dated.filter(t => !t.inbox && t.at < today), ' late') + sec('Due today in your notes', dated.filter(t => !t.inbox && t.at >= today))
      : tdView === 'upcoming' ? days(list) : notes(list))
    + (list.length > tdMax ? `<button class="td-more" data-more>Show ${num(list.length - tdMax)} more</button>` : '');

  if (tdView === 'today' && !list.length && !q && open.length) $('td-list').insertAdjacentHTML('beforeend', `<button class="td-more" data-td-all>See your ${num(open.length)} open to-do${open.length === 1 ? '' : 's'} without a date in All</button>`);
  const olds = tdView === 'today' ? old.filter(t => t.at) : tdView === 'all' ? old : [];
  if (olds.length) $('td-list').insertAdjacentHTML('beforeend', `<button class="td-more" data-td-old>${tdOld ? 'Hide' : 'Show'} ${num(olds.length)} older to-do${olds.length === 1 ? '' : 's'}: ${tdView === 'today' ? 'over two weeks late' : 'over two weeks late or left in old daily notes'}</button>`);
}

function editTask(id, line, fn, wait = 0, want) {
  const n = store.notes.get(id);
  if (!n) return;
  if (isLocked(id)) { toast(`“${n.title}” is locked`); return paintTodos(); }
  if (id === loaded || id === split?.id) commit();
  const lines = store.notes.get(id).body.split('\n');
  if (want !== undefined && lines[line] !== want) line = lines.indexOf(want);
  if (!TASK.test(lines[line] || '') && !REMIND.test(lines[line] || '')) return paintTodos();
  lines[line] = fn(lines[line]);
  store.update(id, { body: lines.join('\n') });
  if (id === loaded || id === split?.id) reload();
  refreshList();
  setTimeout(paintTodos, wait);
}

const toggleTodo = (id, line, on, also = []) => {
  const was = [];
  for (const [cid, cl] of also) editTask(cid, cl, l => { const w = asTask(l).replace(/\[[ xX]\]/, on ? '[x]' : '[ ]'); was.push([cid, cl, l, w]); return w; });
  const more = was.length ? ` · and in ${num(was.length)} other place${was.length === 1 ? '' : 's'}` : '';
  editTask(id, line, l => {
    const t = asTask(l), o = on && remind.roll(t.replace(/\[[ xX]\]/, '[x]')), next = o ? o.line : t.replace(/\[[ xX]\]/, on ? '[x]' : '[ ]');
    const undo = { label: 'Undo', run: () => { editTask(id, line, () => l, 0, next); was.forEach(([i, k, old, w]) => editTask(i, k, () => old, 0, w)); } };
    if (o) toast(`Done · next due ${remind.nice(o.next)}${more}`, 5000, undo);
    else if (on) toast('Done' + more, 4000, undo);
    return next;
  }, on ? 500 : 0);
};

let whenOpen = null;
export function pickWhen(rect, at = null, { clear = !!at } = {}) {
  whenOpen?.(null);
  return new Promise(done => {
    const was = document.activeElement, mid = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
    let day = at ? mid(at) : null, mins = at ? new Date(at).getHours() * 60 + new Date(at).getMinutes() : 540, view = new Date((day || new Date()).getFullYear(), (day || new Date()).getMonth(), 1);
    const tl = m => new Date(2000, 0, 1, m / 60 | 0, m % 60).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const short = m => tl(m).replace(':00', '').replace(' ', '').toLowerCase();
    const now = new Date(), w = now.getDay(), off = d => +new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const QUICK = [
      ['Today', off(0), ICON.sun],
      ['Tomorrow', off(1), ICON.sunrise],
      ['Weekend', off((6 - w + 7) % 7 || 7), ICON.sofa],
      ['Next week', off((8 - w) % 7 || 7), ICON.nextweek],
    ];
    const TIMES = [540, 720, 900, 1080];
    const scrim = Object.assign(document.createElement('div'), { className: 'when-scrim' }), box = Object.assign(document.createElement('div'), { className: 'when' });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Pick a date and time');
    box.innerHTML = `<label class="when-type">${ICON.cal}<input class="when-in" placeholder="Type a date — fri 3pm, oct 12, in 2 days" autocomplete="off" enterkeyhint="done" spellcheck="false"></label>
      <div class="when-quick">${QUICK.map(([l, t, i]) => `<button type="button" data-q="${t}">${i}<span>${l}</span><small>${new Date(t).toLocaleDateString('en-US', t - off(0) < 7 * 864e5 ? { weekday: 'short' } : { weekday: 'short', day: 'numeric' })}</small></button>`).join('')}</div>
      <div class="when-cal"><div class="when-head"><b></b><button type="button" class="ibtn" data-m="-1" aria-label="Previous month">${ICON.chevleft}</button><button type="button" class="ibtn" data-m="1" aria-label="Next month">${ICON.chevright}</button></div><div class="when-grid"></div></div>
      <div class="when-time">${ICON.clock}<label class="spick"><select aria-label="Time">${[...Array(48)].map((_, i) => `<option value="${i * 30}">${tl(i * 30)}</option>`).join('')}</select>${ICON.chevdown}</label><div class="when-tchips">${TIMES.map(m => `<button type="button" data-t="${m}">${short(m)}</button>`).join('')}</div></div>
      <div class="when-foot"><p class="when-sum"></p>${clear ? `<button type="button" class="ibtn" data-clear title="Remove the date" aria-label="Remove the date">${ICON.trash}</button>` : ''}<button type="button" class="btn pri" data-ok>Set</button></div>`;
    const sel = box.querySelector('select'), inp = box.querySelector('.when-in'), sum = box.querySelector('.when-sum'), grid = box.querySelector('.when-grid'), ws = weekStart();
    const time = m => {
      if (![...sel.options].some(o => +o.value === m)) sel.add(new Option(tl(m), m), [...sel.options].find(o => +o.value > m) || null);
      sel.value = mins = m;
      for (const b of box.querySelectorAll('[data-t]')) b.classList.toggle('on', +b.dataset.t === m);
    };
    const stamp = () => +new Date(day.getFullYear(), day.getMonth(), day.getDate(), mins / 60 | 0, mins % 60);
    const summary = () => {
      if (!day) return (sum.innerHTML = '<span>Pick a day</span>');
      const t = stamp(), d = Math.round((+day - dayStartAt()) / 864e5), rel = d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : d > 1 && d < 7 ? day.toLocaleDateString('en-US', { weekday: 'long' }) : day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...day.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {} });
      sum.innerHTML = `<b${t < Date.now() ? ' class="late"' : ''}>${escapeHtml(rel)}</b> at ${escapeHtml(tl(mins))}`;
    };
    const paint = () => {
      const today = dayStartAt(), lead = (view.getDay() - ws + 7) % 7;
      box.querySelector('.when-head b').innerHTML = `${view.toLocaleDateString('en-US', { month: 'long' })} <span>${view.getFullYear()}</span>`;
      grid.innerHTML = [...Array(7)].map((_, i) => `<span>${new Date(2024, 0, 7 + ws + i).toLocaleDateString('en-US', { weekday: 'narrow' })}</span>`).join('')
        + [...Array(42)].map((_, i) => { const d = new Date(view.getFullYear(), view.getMonth(), 1 - lead + i), on = day && +d === +day; return `<button type="button" data-d="${+d}" class="${d.getMonth() !== view.getMonth() ? 'out' : ''}${+d === today ? ' today' : ''}${+d < today ? ' past' : ''}${on ? ' on' : ''}" tabindex="${on || !day && +d === today ? 0 : -1}" aria-label="${escapeAttr(d.toDateString())}"${on ? ' aria-pressed="true"' : ''}>${d.getDate()}</button>`; }).join('');
      time(mins);
      box.querySelector('[data-ok]').disabled = !day;
      for (const b of box.querySelectorAll('[data-q]')) b.classList.toggle('on', !!day && +b.dataset.q === +day);
      summary();
    };
    const finish = v => {
      if (!box.isConnected) return;
      box.remove();
      scrim.remove();
      whenOpen = null;
      layerPop('when');
      if (was?.isConnected && v == null) was.focus?.({ preventScroll: true });
      done(v);
    };
    const go = d => { day = mid(d); view = new Date(day.getFullYear(), day.getMonth(), 1); paint(); };
    whenOpen = finish;
    scrim.onpointerdown = e => { e.preventDefault(); finish(null); };
    inp.oninput = () => {
      const v = inp.value.trim().toLowerCase(), t = v && remind.parse(inp.value, Date.now(), { past: true });
      box.classList.toggle('when-bad', !!v && !t);
      const mon = !t && /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/.exec(v), yr = !t && /\b(20\d\d)\b/.exec(v);
      if (mon || yr) { const y = yr ? +yr[1] : view.getFullYear(), mo = mon ? ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(mon[1]) : view.getMonth(); view = new Date(y + (!yr && mon && mo < new Date().getMonth() ? 1 : 0), mo, 1); paint(); }
      if (!t) return v ? (sum.innerHTML = '<span>Keep typing — “friday 3pm”, “oct 12”, “in 20m”</span>') : summary();
      day = mid(t);
      view = new Date(day.getFullYear(), day.getMonth(), 1);
      mins = new Date(t).getHours() * 60 + new Date(t).getMinutes();
      paint();
    };
    sel.onchange = () => { time(+sel.value); summary(); };
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return finish(null); }
      if (e.key === 'Enter' && (e.target === inp || e.target.dataset.d)) { e.preventDefault(); if (e.target.dataset.d) go(+e.target.dataset.d); if (day) finish(stamp()); return; }
      const step = e.target.dataset.d && { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (step) { e.preventDefault(); const d = new Date(+e.target.dataset.d); d.setDate(d.getDate() + step); go(+d); grid.querySelector('.on')?.focus(); }
    });
    box.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.d) return go(+b.dataset.d);
      if (b.dataset.m) { view = new Date(view.getFullYear(), view.getMonth() + +b.dataset.m, 1); return paint(); }
      if (b.dataset.t) { time(+b.dataset.t); return summary(); }
      if (b.dataset.q) {
        go(+b.dataset.q);
        if (+day === dayStartAt() && stamp() < Date.now()) time(Math.min(1410, Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 30) * 30));
        return finish(stamp());
      }
      if ('ok' in b.dataset && day) return finish(stamp());
      if ('clear' in b.dataset) return finish('clear');
    };
    box.ondblclick = e => { const b = e.target.closest('[data-d]'); if (b) { go(+b.dataset.d); finish(stamp()); } };
    document.body.append(scrim, box);
    pick.enhance(box);
    paint();
    layerPush('when');
    if (isMobile()) box.classList.add('when-low');
    else {
      const vv = visualViewport, w = box.offsetWidth, h = box.offsetHeight, top = vv?.offsetTop || 0, H = vv?.height || innerHeight, W = vv?.width || innerWidth;
      box.style.left = Math.max(8, Math.min(rect.left, W - w - 8)) + 'px';
      box.style.top = (rect.bottom + 6 + h > top + H - 8 && rect.top - 6 - h > top + 8 ? rect.top - 6 - h : Math.max(top + 8, Math.min(rect.bottom + 6, top + H - h - 8))) + 'px';
    }
    if (!docked()) inp.focus({ preventScroll: true });
  });
}

live.setWhenHandler((rect, cur) => pickWhen(rect, cur ? remind.parse(cur) : null, { clear: !!cur }).then(v => typeof v === 'number' ? remind.stamp(v) : v));
live.setDateReader(t => { const b = remind.bareAt(t); return b && { ...b, stamp: remind.stamp(b.at), nice: remind.nice(b.at) }; });

async function dateTodo(id, line, has, rect) {
  const t = tasksIn([store.notes.get(id)].filter(Boolean)).find(x => x.line === line);
  const v = await pickWhen(rect, t?.at || null, { clear: has });
  if (v == null) return;
  editTask(id, line, l => l.replace(/\s*@remind\s+(?:\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?|[^@\n]*)/i, '').trimEnd() + (v === 'clear' ? '' : ' @remind ' + remind.stamp(v)));
}

// What js/reminders.js shows and does. Every workspace counts (like the notifications), since a reminder kept in the one you're not in is easily missed;
// Archives, archived and trashed notes don't.
const spaceFor = n => spaces.on() && spaces.of(n.folder) !== spaces.current() && spaces.of(n.folder);
const goReminder = (id, line) => {
  const n = store.notes.get(id), s = n && spaceFor(n);
  if (s) switchSpace(s.id);
  if (isMobile()) { toggleSide(false); if (state.rail) toggleRail(false); }
  openTaskLine(id, line);
};
const remindersApi = {
  rows: () => dedupe(tasksIn(store.live().filter(n => n.body.includes('@remind') && !isTemplate(n) && !store.meta(n).archived && !n.tags.includes('test-note') && !(spaces.on() && spaces.of(n.folder)?.archive)), t => !t.done && t.at))
    .map(t => ({ ...t, space: spaceFor(t.n)?.name || '' })),
  small: () => isMobile(), calm: () => REDUCED.matches,
  read: text => { const t = text.trim() && todoText(text); return t ? atOf(t) : 0; },
  add: (text, at) => addTodo(`${todoText(text).replace(REMIND, ' ').replace(/\s+/g, ' ').trim() || 'Reminder'} @remind ${remind.stamp(at)}`),
  tick: (id, line, also) => toggleTodo(id, line, true, also),
  later: (id, line, rect) => dateTodo(id, line, false, rect),
  pick: (rect, at) => pickWhen(rect, at, { clear: false }),
  open: goReminder,
  // Home, Tasks and Tidy up have no inspector: there the reminder's own note opens.
  show: (id, line) => { if (['home-page', 'tasks-page', 'tidy-page'].some(c => el.app.classList.contains(c)) && !isMobile()) return goReminder(id, line); reminders.show(); toggleRail(true); },
};
function openReminders() {
  if (!state.active || !$('tidy').hidden || !el.todos.hidden) return openTodos();
  toggleRail(true);
  reminders.show(true);
}

// The date an add box has read so far, shown beside it before the to-do is added (Tasks and Home).
function paintWhen(box, text) {
  const v = text.trim(), t = v && todoText(v), at = t && atOf(t), ev = t && remind.EVERY.exec(t), lab = ev && remind.every(ev[1])?.label;
  box.hidden = !at && !lab;
  box.innerHTML = `${at ? ICON.bell + escapeHtml(remind.nice(at)) : ''}${lab ? `<i title="Repeats ${escapeAttr(lab)}">${REPEAT}</i>` : ''}`;
}

function bindTodos() {
  el.todos.querySelector('.dimall').onclick = closeTodos;
  $('tidy').querySelector('.dimall').onclick = $('ty-close').onclick = closeTidy;
  $('ty-list').onclick = e => { const b = e.target.closest('[data-do]'); if (b && ty) tidyAct(b); };
  $('td-close').onclick = closeTodos;
  $('td-calb').onclick = () => openCalendar();
  $('td-page').onclick = openTodoNote;
  $('td-q').oninput = () => { tdMax = 300; paintTodos(); };
  $('td-add').onsubmit = e => { e.preventDefault(); addTodo($('td-new').value); $('td-new').value = ''; $('td-when').hidden = true; };
  $('td-new').oninput = () => paintWhen($('td-when'), $('td-new').value);
  $('td-seg').onclick = e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    tdSet(b.dataset.v);
    paintTodos();
    $('td-list').scrollTop = 0;
  };
  $('td-list').addEventListener('change', e => e.target.matches('input[data-id]') && toggleTodo(e.target.dataset.id, +e.target.dataset.line, e.target.checked, alsoOf(e.target)));
  $('td-list').addEventListener('contextmenu', e => {
    const row = e.target.closest('.td-row');
    if (!row || e.shiftKey || e.target.matches('.td-edit')) return;
    e.preventDefault();
    taskMenu(e.clientX, e.clientY, row);
  });
  $('td-list').addEventListener('click', e => {
    if (e.target.closest('[data-more]')) { tdMax += 300; return paintTodos(); }
    if (e.target.closest('[data-td-all]')) return $('td-seg').querySelector('[data-v=all]').click();
    if (e.target.closest('[data-td-old]')) { tdOld = !tdOld; return paintTodos(); }
    if (e.target.closest('[data-td-page]')) return openTodoPage();
    if (e.target.closest('[data-td-done]')) { tdDone = !tdDone; return paintTodos(); }
    const pn = e.target.closest('[data-pin]');
    if (pn) return editTask(pn.dataset.pin, +pn.dataset.line, l => PINNED.test(l) ? l.replace(PINS, '').trimEnd() : l.trimEnd() + ' @pin');
    const ed = e.target.closest('[data-edit]');
    if (ed) return editMine(ed);
    const del = e.target.closest('[data-del]');
    if (del) return dropTodo(inboxNote()?.id, +del.dataset.del);
    const d = e.target.closest('[data-date]');
    if (d) return dateTodo(d.dataset.date, +d.dataset.line, d.classList.contains('set'), d.getBoundingClientRect());
    const b = e.target.closest('[data-open]');
    if (!b) return;
    if (b.dataset.open === inboxNote()?.id) { tdSet('mine'); paintTodos(); return $('td-list').scrollTop = 0; }
    closeTodos();
    if (b.dataset.line === undefined) return openNote(b.dataset.open);
    openTaskLine(b.dataset.open, +b.dataset.line);
  });
}

function editMine(b, id = b.dataset.edit, line = +b.dataset.line) {
  const n = store.notes.get(id), t = n && tasksIn([n]).find(x => x.line === line);
  if (!t) return paintTodos();
  if (isLocked(n.id)) return toast(`“${n.title}” is locked`);
  const inp = Object.assign(document.createElement('input'), { className: 'td-edit', value: t.text, spellcheck: true, enterKeyHint: 'done' });
  inp.setAttribute('aria-label', 'Edit to-do');
  b.replaceWith(inp);
  inp.focus();
  inp.setSelectionRange(inp.value.length, inp.value.length);
  let over = false;
  const end = save => {
    if (over) return;
    over = true;
    const v = inp.value.replace(/\s+/g, ' ').trim();
    if (!save || !v || v === t.text) return paintTodos();
    editTask(n.id, line, l => {
      const keep = [!/@remind\b/i.test(v) && (REMIND.exec(l)?.[0] || PHRASE.exec(l)?.[0]), !/@every\b/i.test(v) && remind.EVERY.exec(l)?.[0], !PINNED.test(v) && PINNED.test(l) && '@pin'].filter(Boolean).map(x => x.trim());
      return /^(\s*(?:[-*+]\s+(?:\[[ xX]\]\s*)?|\d{1,9}[.)]\s+)?)/.exec(l)[1] + [v, ...keep].join(' ');
    });
  };
  inp.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); end(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); }
  };
  inp.onblur = () => end(true);
}

function taskMenu(x, y, row) {
  const box = row.querySelector('input[data-id]'), id = box.dataset.id, line = +box.dataset.line, n = store.notes.get(id);
  const t = n && tasksIn([n]).find(k => k.line === line);
  if (!t) return;
  const rect = (row.querySelector('.td-date') || row).getBoundingClientRect();
  openMenu(x, y, [
    ['Edit', 'edit', () => editMine(row.querySelector('.td-text'), id, line)],
    [t.done ? 'Mark as not done' : 'Mark as done', 'task', () => toggleTodo(id, line, !t.done, alsoOf(box))],
    !t.done && [t.pin ? 'Unpin' : 'Pin to the top', 'star', () => editTask(id, line, l => PINNED.test(l) ? l.replace(PINS, '').trimEnd() : l.trimEnd() + ' @pin')],
    null,
    [t.at ? 'Change date…' : 'Set a date…', 'cal', () => dateTodo(id, line, !!t.at, rect)],
    t.at && ['Remove date', 'x', () => editTask(id, line, l => l.replace(/\s*@remind\s+(?:\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?|[^@\n]*)/i, '').trimEnd())],
    null,
    ['Copy text', 'copy', () => navigator.clipboard?.writeText(t.text).then(() => toast('Copied'), () => toast('Couldn’t copy'))],
    t.inbox ? ['Edit list as text', 'note', openTodoNote] : [`Open in “${n.title}”`, 'note', () => { closeTodos(); openTaskLine(id, line); }],
    null,
    ['Delete', 'trash', () => dropTodo(id, line), true],
  ]);
}

function dropTodo(id, line) {
  const n = store.notes.get(id);
  if (!n) return;
  if (isLocked(n.id)) return toast(`“${n.title}” is locked`);
  if (n.id === loaded || n.id === split?.id) commit();
  const lines = store.notes.get(n.id).body.split('\n'), was = lines[line];
  if (!TASK.test(was || '') && !REMIND.test(was || '')) return paintTodos();
  const t = tasksIn([n]).find(x => x.line === line);
  const put = body => { store.update(n.id, { body }); if (n.id === loaded || n.id === split?.id) reload(); refreshList(); paintTodos(); };
  lines.splice(line, 1);
  put(lines.join('\n'));
  toast(`Deleted “${t?.text || 'to-do'}”`, 5000, { label: 'Undo', run: () => { const now = store.notes.get(n.id)?.body.split('\n'); if (now) { now.splice(Math.min(line, now.length), 0, was); put(now.join('\n')); } } });
}

function openTaskLine(id, line) {
  if (id === inboxNote()?.id) return openTodoPage();
  openNote(id);
  requestAnimationFrame(() => {
    if (state.mode === 'live') return live.gotoLine(line);
    const pos = el.editor.value.split('\n').slice(0, line).join('\n').length + 1;
    el.editor.focus();
    el.editor.setSelectionRange(pos, pos);
  });
}

let cal = { y: 0, m: 0, day: 0 };
const dayKey = ts => { const d = new Date(ts); return d.getFullYear() * 1e4 + d.getMonth() * 100 + d.getDate(); };
const weekStart = () => { try { return (new Intl.Locale(navigator.language).weekInfo?.firstDay ?? 7) % 7; } catch { return 0; } };

export function openCalendar(at) {
  const day = typeof at === 'number' ? at : dayStartAt(), t = new Date(day);
  cal = { y: t.getFullYear(), m: t.getMonth(), day };
  $('cal').hidden = false;
  layerPush('cal');
  paintMnav();
  paintCal();
  $('cal-grid').querySelector('.sel')?.focus();
}

function closeCalendar() {
  if ($('cal').hidden) return;
  $('cal').hidden = true;
  paintMnav();
  layerPop('cal');
}

function calDays() {
  const by = new Map(), at = (ts, k, v) => { const key = dayKey(ts); if (!by.has(key)) by.set(key, { made: [], edited: [], due: [] }); by.get(key)[k].push(v); };
  for (const n of store.live()) {
    if (isTemplate(n) || store.meta(n).archived || store.meta(n).todo || !spaces.has(n)) continue;
    const made = n.created || n.updated;
    at(made, 'made', n);
    if (dayKey(n.updated) !== dayKey(made)) at(n.updated, 'edited', n);
  }
  for (const t of dueTasks()) if (t.at) at(t.at, 'due', t);
  return by;
}

const CAL_TASK = ICON.circle, CAL_DONE = ICON.select;
const CAL_NOTE = ICON.note, CAL_EDIT = ICON.pencil;
const CAL_TICK = ICON.check;

function paintCal() {
  const by = calDays(), today = dayKey(Date.now()), now = Date.now(), ws = weekStart();
  const first = new Date(cal.y, cal.m, 1), lead = (first.getDay() - ws + 7) % 7;
  $('cal-title').innerHTML = `${first.toLocaleDateString('en-US', { month: 'long' })} <span>${cal.y}</span>`;
  const names = [...Array(7)].map((_, i) => new Date(2024, 0, 7 + ws + i).toLocaleDateString('en-US', { weekday: 'short' }));
  let html = names.map(d => `<span class="cal-wd">${d}</span>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(cal.y, cal.m, 1 - lead + i), key = dayKey(+d), x = by.get(key);
    const count = x ? x.made.length + x.edited.length : 0, open = x ? x.due.filter(t => !t.done) : [], late = open.some(t => t.at < now);
    const tip = [count && `${count} note${count === 1 ? '' : 's'}`, open.length && `${open.length} to-do${open.length === 1 ? '' : 's'} due`].filter(Boolean).join(' · ');
    html += `<button class="cal-d${d.getMonth() !== cal.m ? ' out' : ''}${d.getDay() % 6 ? '' : ' we'}${key === today ? ' today' : ''}${+d === cal.day ? ' sel' : ''}" data-day="${+d}" style="--h:${Math.min(4, Math.ceil(count / 2))}" aria-label="${escapeAttr(d.toDateString() + (tip ? ', ' + tip : ''))}"${tip ? ` title="${escapeAttr(tip)}"` : ''}><b>${d.getDate()}</b><span class="cal-marks">${
      '<i class="cal-dot"></i>'.repeat(Math.min(3, Math.ceil(count / 2)))}${open.length ? `<i class="cal-due${late ? ' late' : ''}">${CAL_TICK}${open.length > 9 ? '9+' : open.length}</i>` : ''}</span></button>`;
  }
  $('cal-grid').innerHTML = html;
  const x = by.get(dayKey(cal.day)) || { made: [], edited: [], due: [] }, day = new Date(cal.day);
  const note = (n, at, icon) => `<button class="cal-row" data-open="${n.id}">${icon}<span>${escapeHtml(n.title || 'Untitled')}</span><time>${clock(new Date(at))}</time></button>`;
  const made = n => n.created || n.updated;
  const task = t => `<button class="cal-row${t.done ? ' done' : ''}${!t.done && t.at < now ? ' late' : ''}" data-open="${t.n.id}" data-line="${t.line}">${t.done ? CAL_DONE : CAL_TASK}<span>${escapeHtml(t.text || 'Empty to-do')}<em>${escapeHtml(t.n.title)}</em></span><time>${clock(new Date(t.at))}</time></button>`;
  const sec = (title, list, row) => list.length ? `<section><h5>${title}<i>${list.length}</i></h5>${list.map(row).join('')}</section>` : '';
  $('cal-day').innerHTML = `<div class="cd-head${dayKey(cal.day) === today ? ' today' : ''}"><b>${day.getDate()}</b><div><span>${day.toLocaleDateString('en-US', { weekday: 'long' })}</span><small>${day.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}${dayKey(cal.day) === today ? '<em>Today</em>' : ''}</small></div></div>`
    + (sec('Due', x.due.sort((a, b) => a.at - b.at), task) + sec('Created', x.made.sort((a, b) => made(b) - made(a)), n => note(n, made(n), CAL_NOTE))
      + sec('Last edited', x.edited.sort((a, b) => b.updated - a.updated), n => note(n, n.updated, CAL_EDIT))
      || `<p class="cal-none">${ICON.cal}Nothing on this day</p>`)
    + `<div class="cd-acts"><button class="btn" data-cal-todo>Add a to-do</button><button class="btn" data-cal-note>New note</button></div><p class="cal-key"><i class="cal-dot"></i> notes made or edited · <i class="cal-due">${CAL_TICK}</i> to-dos due · darker days had more writing</p>`;
}

function calMove(months, days = 0) {
  const d = new Date(cal.day);
  if (months) { cal.m += months; d.setFullYear(cal.y, cal.m, Math.min(d.getDate(), new Date(cal.y, cal.m + 1, 0).getDate())); }
  else d.setDate(d.getDate() + days);
  cal = { y: d.getFullYear(), m: d.getMonth(), day: +d };
  paintCal();
  $('cal-grid').querySelector('.sel')?.focus();
}

let mc = { y: 0, m: 0, day: 0 };
const sky = h => h < 5 || h >= 21 ? 'night' : h < 9 ? 'dawn' : h < 17 ? 'day' : 'dusk';
const isoWeek = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); };

function openMiniCal() {
  const m = $('mcal');
  if (!m.hidden) return closeMiniCal();
  const t = new Date();
  mc = { y: t.getFullYear(), m: t.getMonth(), day: dayStartAt() };
  m.hidden = false;
  layerPush('mcal');
  $('greet').classList.add('on');
  paintMiniCal();
  const r = $('greet').getBoundingClientRect(), w = m.offsetWidth;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
  m.style.top = r.bottom + 6 + 'px';
  $('mc-grid').querySelector('.sel')?.focus({ preventScroll: true });
}

function closeMiniCal() {
  if ($('mcal').hidden) return;
  $('mcal').hidden = true;
  $('greet').classList.remove('on');
  layerPop('mcal');
}

function paintMiniCal() {
  const now = new Date(), h = now.getHours(), by = calDays(), today = dayKey(+now), ws = weekStart();
  const [hm, ap] = clock(now).split(' '), mins = h * 60 + now.getMinutes();
  let orb;
  if (mins < 360 || mins > 1260) orb = '<g class="mc-stars"><circle cx="22" cy="14" r="1"/><circle cx="48" cy="8" r="1.3"/><circle cx="74" cy="18" r=".9"/><circle cx="96" cy="9" r="1.1"/></g><path class="mc-moon" d="M64 13a10 10 0 1010.5 14.6A8 8 0 0164 13z"/>';
  else {
    const a = Math.PI * (1 - (mins - 360) / 900), x = (60 + 48 * Math.cos(a)).toFixed(1), y = (56 - 48 * Math.sin(a)).toFixed(1);
    orb = `<circle class="mc-glow" cx="${x}" cy="${y}" r="13"/><circle class="mc-sun" cx="${x}" cy="${y}" r="7"/>`;
  }
  $('mc-hero').className = 'mc-hero ' + sky(h);
  $('mc-hero').innerHTML = `<div class="mc-clock"><b>${hm}<small>${ap || ''}</small></b><span>${now.toLocaleDateString('en-US', { weekday: 'long' })}, ${now.getDate()} ${now.toLocaleDateString('en-US', { month: 'long' })}</span><em>${greeting(h)}</em></div>`
    + `<svg class="mc-arc" viewBox="0 0 120 60" aria-hidden="true"><path class="mc-track" d="M12 56a48 48 0 0196 0"/><path class="mc-ground" d="M4 56.5h112"/>${orb}</svg>`;
  const first = new Date(mc.y, mc.m, 1), lead = (first.getDay() - ws + 7) % 7;
  $('mc-title').innerHTML = `${first.toLocaleDateString('en-US', { month: 'long' })} <span>${mc.y}</span>`;
  let html = [...Array(7)].map((_, i) => `<span class="mc-wd">${new Date(2024, 0, 7 + ws + i).toLocaleDateString('en-US', { weekday: 'narrow' })}</span>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(mc.y, mc.m, 1 - lead + i), key = dayKey(+d), x = by.get(key);
    const count = x ? x.made.length + x.edited.length : 0, open = x ? x.due.filter(t => !t.done) : [], late = open.some(t => t.at < +now);
    const tip = [count && `${count} note${count === 1 ? '' : 's'}`, open.length && `${open.length} to-do${open.length === 1 ? '' : 's'} due`].filter(Boolean).join(' · ');
    html += `<button class="mc-d${d.getMonth() !== mc.m ? ' out' : ''}${d.getDay() % 6 ? '' : ' we'}${key === today ? ' today' : ''}${+d === mc.day ? ' sel' : ''}" data-day="${+d}" tabindex="${+d === mc.day ? 0 : -1}" aria-label="${escapeAttr(d.toDateString() + (tip ? ', ' + tip : ''))}"${tip ? ` title="${escapeAttr(tip)}"` : ''}>${d.getDate()}<span>${
      '<i></i>'.repeat(Math.min(3, Math.ceil(count / 2)))}${open.length ? `<i class="${late ? 'late' : 'due'}"></i>` : ''}</span></button>`;
  }
  $('mc-grid').innerHTML = html;
  const x = by.get(dayKey(mc.day)) || { made: [], edited: [], due: [] }, day = new Date(mc.day), dk = dayKey(mc.day);
  const rel = dk === today ? 'Today' : dk === dayKey(dayStartAt(1)) ? 'Tomorrow' : dk === dayKey(dayStartAt(-1)) ? 'Yesterday' : day.toLocaleDateString('en-US', { weekday: 'long' });
  const tasks = x.due.filter(t => !t.done).sort((a, b) => a.at - b.at), notes = [...new Map([...x.made, ...x.edited].map(n => [n.id, n])).values()].sort((a, b) => b.updated - a.updated);
  const rows = [...tasks.slice(0, 3).map(t => `<button class="mc-row${t.at < +now ? ' late' : ''}" data-open="${t.n.id}" data-line="${t.line}">${CAL_TASK}<span>${escapeHtml(t.text || 'Empty to-do')}</span><time>${clock(new Date(t.at))}</time></button>`),
    ...notes.slice(0, tasks.length ? 2 : 3).map(n => `<button class="mc-row" data-open="${n.id}">${CAL_NOTE}<span>${escapeHtml(n.title || 'Untitled')}</span><time>${clock(new Date(n.updated))}</time></button>`)];
  const more = tasks.length + notes.length - rows.length;
  $('mc-day').innerHTML = `<div class="mc-dh"><b>${rel}</b><span>${day.getDate()} ${day.toLocaleDateString('en-US', { month: 'short' })}</span><button class="mc-pill" data-mc-todo title="Add a to-do on this day">+ To-do</button></div>`
    + (rows.join('') || `<p class="mc-none">${dk < today ? 'Nothing written this day' : 'A clear day'}</p>`)
    + `<button class="mc-full" data-mc-full>${more > 0 ? `${more} more · ` : ''}Open in Calendar${ICON.chevright}</button>`;
  const y0 = new Date(now.getFullYear(), 0, 1), days = Math.round((new Date(now.getFullYear() + 1, 0, 1) - y0) / 864e5), nth = Math.floor((dayStartAt() - +y0) / 864e5) + 1;
  $('mc-foot').innerHTML = `<div><span>Week ${isoWeek(now)} · Day ${nth} of ${days}</span><b>${Math.round(nth / days * 100)}% of ${now.getFullYear()}</b></div><i style="--p:${(nth / days * 100).toFixed(1)}%"></i>`;
}

function mcMove(months, days = 0) {
  const d = new Date(mc.day);
  if (months) d.setFullYear(mc.y, mc.m + months, Math.min(d.getDate(), new Date(mc.y, mc.m + months + 1, 0).getDate()));
  else d.setDate(d.getDate() + days);
  mc = { y: d.getFullYear(), m: d.getMonth(), day: +d };
  paintMiniCal();
  $('mc-grid').querySelector('.sel')?.focus({ preventScroll: true });
}

function bindMiniCal() {
  const m = $('mcal');
  $('greet').onclick = openMiniCal;
  $('mc-prev').onclick = () => mcMove(-1);
  $('mc-next').onclick = () => mcMove(1);
  $('mc-today').onclick = () => { const t = new Date(); mc = { y: t.getFullYear(), m: t.getMonth(), day: dayStartAt() }; paintMiniCal(); };
  const full = () => { const at = mc.day; closeMiniCal(); openCalendar(at); };
  $('mc-grid').onclick = e => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    const d = new Date(+b.dataset.day);
    mc = { y: d.getFullYear(), m: d.getMonth(), day: +d };
    paintMiniCal();
    $('mc-grid').querySelector('.sel')?.focus({ preventScroll: true });
  };
  $('mc-grid').ondblclick = e => e.target.closest('[data-day]') && full();
  $('mc-grid').onkeydown = e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step) { e.preventDefault(); mcMove(0, step); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); mcMove(e.key === 'PageUp' ? -1 : 1); }
    else if (e.key === 'Enter') { e.preventDefault(); full(); }
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); $('mc-today').click(); $('mc-grid').querySelector('.sel')?.focus(); }
  };
  $('td-cal').onclick = e => {
    const b = e.target.closest('[data-tc], [data-day], [data-open]');
    if (!b) return;
    const k = b.dataset.tc, d = b.dataset.day ? new Date(+b.dataset.day) : null;
    if (b.dataset.open) return b.dataset.line === undefined ? (closeTodos(), openNote(b.dataset.open)) : openTaskLine(b.dataset.open, +b.dataset.line);
    if (k === 'cal') return openCalendar(tc.day);
    if (k === 'today') tc = null;
    else if (d) tc = { y: d.getFullYear(), m: d.getMonth(), day: +d };
    else { const n = new Date(tc.y, tc.m + +k, 1); tc = { y: n.getFullYear(), m: n.getMonth(), day: +n }; }
    paintTdCal();
  };
  $('mc-day').onclick = async e => {
    if (e.target.closest('[data-mc-full]')) return full();
    if (e.target.closest('[data-mc-todo]')) {
      const day = mc.day;
      closeMiniCal();
      const text = await modal({ title: `To-do for ${new Date(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`, value: '', placeholder: 'What needs doing?', ok: 'Add' });
      if (text?.trim()) { addTodo(`${text.trim()} @remind ${remind.stamp(day + 9 * 36e5)}`); toast('Added to Tasks'); }
      return;
    }
    const b = e.target.closest('[data-open]');
    if (!b) return;
    closeMiniCal();
    b.dataset.line === undefined ? openNote(b.dataset.open) : openTaskLine(b.dataset.open, +b.dataset.line);
  };
  addEventListener('pointerdown', e => !m.hidden && !m.contains(e.target) && !e.target.closest('#greet') && closeMiniCal(), true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !m.hidden) { e.preventDefault(); e.stopPropagation(); closeMiniCal(); $('greet').focus({ preventScroll: true }); } }, true);
  addEventListener('resize', closeMiniCal);
}

function bindCalendar() {
  $('cal').querySelector('.dimall').onclick = closeCalendar;
  $('cal-close').onclick = closeCalendar;
  $('cal-prev').onclick = () => calMove(-1);
  $('cal-next').onclick = () => calMove(1);
  $('cal-today').onclick = () => { const t = new Date(); cal = { y: t.getFullYear(), m: t.getMonth(), day: dayStartAt() }; paintCal(); };
  $('cal-grid').onclick = e => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    const d = new Date(+b.dataset.day);
    cal = { y: d.getFullYear(), m: d.getMonth(), day: +d };
    paintCal();
  };
  $('cal-grid').onkeydown = e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step) { e.preventDefault(); calMove(0, step); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); calMove(e.key === 'PageUp' ? -1 : 1); }
  };
  $('cal-day').onclick = async e => {
    if (e.target.closest('[data-cal-note]')) { closeCalendar(); return onCommand('new'); }
    if (e.target.closest('[data-cal-todo]')) {
      const day = cal.day, text = await modal({ title: `To-do for ${new Date(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`, value: '', placeholder: 'What needs doing?', ok: 'Add' });
      if (text?.trim()) { addTodo(`${text.trim()} @remind ${remind.stamp(day + 9 * 36e5)}`); paintCal(); toast('Added to Tasks'); }
      return;
    }
    const b = e.target.closest('[data-open]');
    if (!b) return;
    closeCalendar();
    openNote(b.dataset.open);
    if (b.dataset.line === undefined) return;
    const line = +b.dataset.line;
    requestAnimationFrame(() => {
      if (state.mode === 'live') return live.gotoLine(line);
      const pos = el.editor.value.split('\n').slice(0, line).join('\n').length + 1;
      el.editor.focus();
      el.editor.setSelectionRange(pos, pos);
    });
  };
}

export function closeHistory() {
  if (el.history.hidden) return;
  el.history.hidden = true;
  layerPop('history');
  hs.id = null;
  hs.list = [];
  live.setSource('', el.hdoc);
}

async function restoreVersion() {
  const v = hs.list[hs.i], n = store.notes.get(hs.id);
  if (!v || v.current || !n) return;
  commit();
  await history.capture(store.plain(n), true).catch(e => console.error(e));
  store.update(n.id, { body: v.body });
  if (n.id === loaded) loadActive();
  if (split?.id === n.id) loadSplit();
  closeHistory();
  refreshList();
  toast('Restored the version from ' + stamp(v.at) + ' — the one it replaced is in the history too', 3500);
}

function bindHistory() {
  el.history.querySelector('.dimall').onclick = closeHistory;
  $('h-close').onclick = closeHistory;
  $('h-list').onclick = e => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    pickVersion(+b.dataset.i);
    if (!isPhone()) return;
    el.history.classList.remove('home');
    $('h-title').textContent = b.querySelector('span').textContent;
    layerPush('version');
  };
  $('h-back').onclick = versionsHome;
  $('h-restore').onclick = restoreVersion;
  $('h-changes').onclick = () => { hs.diff = !hs.diff; paintChanges(); };
  $('h-copy').onclick = () => { const v = hs.list[hs.i]; v && navigator.clipboard?.writeText(v.body).then(() => toast('Copied')); };
  $('peek-close').onclick = () => closePeek();
  $('peek-open').onclick = () => closePeek(true);
  el.selbar.onclick = e => { const b = e.target.closest('[data-sel]'); if (b) selAct(b.dataset.sel); };
}

let goals = {};
try { goals = JSON.parse(localStorage.getItem('npplus.goals') || '{}') || {}; } catch {}
const goalOf = id => +goals[id] || 0, goalMet = new Set(), goalSeen = new Set();
const saveGoals = quiet => { try { localStorage.setItem('npplus.goals', JSON.stringify(goals)); } catch {} if (!quiet) itemChanged('goals'); };

async function setGoal(id) {
  const v = await modal({ title: 'Word goal', note: 'How many words to aim for in this note. Leave it empty to remove the goal.', value: goalOf(id) ? String(goalOf(id)) : '', placeholder: 'e.g. 500', ok: 'Set goal' });
  if (v === null) return;
  const g = Math.min(1e6, parseInt(v.replace(/[^0-9]/g, ''), 10) || 0);
  g ? (goals[id] = g) : delete goals[id];
  saveGoals();
  goalMet.delete(id);
  goalSeen.delete(id);
  const n = store.notes.get(id);
  if (n && id === loaded) paintMeta(n);
  toast(g ? `Goal: ${num(g)} words` : 'Goal removed');
}

function goalText(n) {
  const g = goalOf(n.id);
  if (!g) return '';
  const w = countWords(n.body);
  if (!goalSeen.has(n.id)) { goalSeen.add(n.id); if (w >= g) goalMet.add(n.id); }
  if (w >= g && !goalMet.has(n.id)) { goalMet.add(n.id); toast(`Goal reached · ${num(g)} words`); }
  if (w < g) goalMet.delete(n.id);
  return w >= g ? `${num(w)} / ${num(g)} words ✓` : `${num(w)} / ${num(g)} words · ${Math.floor(w / g * 100)}%`;
}

const untitled = (host, n) => host.style.setProperty('--untitled', JSON.stringify(store.mediaTitle(n.body) || 'Untitled'));

const TAGS_ONLY = /^\s*(?:\\?#[^\s#]+\s*)+$/;
function paintMeta(n) {
  untitled(el.live, n);
  const shown = n.body.split('\n').slice(1, 6).some(l => TAGS_ONLY.test(l) && /#\p{L}/u.test(l));
  el.live.style.setProperty('--meta', JSON.stringify(
    [goalText(n), 'Edited ' + edited(n.updated) + (n.folder ? ' in ' + n.folder : ''), ...shown ? [] : n.tags.slice(0, 4).map(t => '#' + t)].filter(Boolean).join('    ').replace(/\\/g, '')));
  paintProps(n, shown);
}

const STAMP = /^(?![ \t]*[-*+][ \t]+\[[xX]\]).*@remind[ \t]+(\d{4})-(\d\d)-(\d\d)(?:[ \t]+(\d\d):(\d\d))?/;
const propDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const propTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function paintProps(n, shown) {
  const box = $('props');
  let due = null;
  n.body.split('\n').forEach((l, i) => {
    const m = STAMP.exec(l);
    if (!m) return;
    const at = new Date(+m[1], m[2] - 1, +m[3], m[4] ? +m[4] : 9, m[5] ? +m[5] : 0);
    if (!isNaN(at) && (!due || at < due.at)) due = { at, i };
  });
  // A tag line right under the title already shows its tags there. The closing ones are tucked away by Live (`tuck`), so these are their tags.
  const lines = n.body.split('\n');
  let end = lines.length;
  while (end > 1 && (!lines[end - 1].trim() || TAGS_ONLY.test(lines[end - 1]))) end--;
  const top = shown && lines.slice(1, Math.min(6, end)).find(l => TAGS_ONLY.test(l)) || '';
  const tags = n.tags.filter(t => !top.split(/\s+/).includes('#' + t)), goal = goalText(n);
  box.innerHTML = `<button class="prop" data-p="folder" title="Move to a folder">${ICON.folder}<span>${escapeHtml(n.folder ? n.folder.replaceAll('/', ' / ') : 'No folder')}</span></button>`
    + tags.map(t => `<span class="ptag" style="--h:${hue(t)}"><button data-tag="${escapeAttr(t)}" title="Show notes tagged #${escapeAttr(t)}">${escapeHtml(t)}</button><button class="ptag-x" data-untag="${escapeAttr(t)}" title="Remove from this note" aria-label="Remove tag ${escapeAttr(t)}">${ICON.x}</button></span>`).join('')
    + `<button class="prop add${n.tags.length ? ' solo' : ''}" data-p="tag" title="Add a tag" aria-label="Add a tag">${n.tags.length ? ICON.plus : ICON.tag}${n.tags.length ? '' : '<span>Add tag</span>'}</button>`
    + (due ? `<button class="prop rem${due.at < Date.now() ? ' late' : ''}" data-line="${due.i}" title="Go to the reminder">${ICON.bell}<span>${escapeHtml(propDay.format(due.at) + ', ' + propTime.format(due.at))}</span></button>` : '')
    + `<span class="pm">${escapeHtml([goal, 'Edited ' + edited(n.updated)].filter(Boolean).join(', '))}</span>`;
  box.hidden = false;
  el.live.classList.add('has-props');
  placeProps();
}

let propsAt = '';
function placeProps() {
  const box = $('props'), h = el.live.firstElementChild;
  if (box.hidden) return;
  const on = !!h && h.dataset.k === 'h1';
  box.classList.toggle('off', !on);
  if (!on) return;
  const ph = box.offsetHeight, p = box.parentNode, r = h.getBoundingClientRect(), pr = p.getBoundingClientRect();
  const at = `${ph}|${Math.round(r.bottom - pr.top + p.scrollTop - 24 - ph)}|${Math.round(r.left - pr.left)}|${Math.round(r.width)}`;
  if (at === propsAt) return;
  propsAt = at;
  const [, top, left, width] = at.split('|');
  el.live.style.setProperty('--props-h', ph + 'px');
  Object.assign(box.style, { top: top + 'px', left: left + 'px', width: width + 'px' });
}

let wordsNow = 0, barT = 0, statsT = 0, statsBody = null, posFrame = 0;

function statsSoon() {
  clearTimeout(statsT);
  statsT = setTimeout(() => { if (el.editor.value !== statsBody) paintStats(el.editor.value); }, 300);
}
const posSoon = () => posFrame || (posFrame = requestAnimationFrame(() => { posFrame = 0; paintPos(); }));

function paintReadbar(moving) {
  const p = el.panes, max = p.scrollHeight - p.clientHeight, bar = $('readbar');
  bar.hidden = !loaded || state.mode !== 'live' || max < 300 || wordsNow < 150;
  if (bar.hidden) return;
  const f = Math.max(0, Math.min(1, p.scrollTop / max)), left = wordsNow * (1 - f) / 230;
  bar.firstElementChild.style.transform = `scaleX(${f})`;
  const label = f > .985 ? 'The end' : left < 1 ? 'Under a minute left' : `${Math.ceil(left)} min left`;
  if (bar.lastElementChild.textContent !== label) bar.lastElementChild.textContent = label;
  if (!moving) return;
  bar.classList.add('moving');
  clearTimeout(barT);
  barT = setTimeout(() => bar.classList.remove('moving'), 1400);
}

function paintStats(body, w = countWords(body)) {
  wordsNow = w;
  statsBody = body;
  const n = store.notes.get(loaded);
  el.stats.replaceChildren(...[`${num(w)} word${w === 1 ? '' : 's'}`, w && `${Math.max(1, Math.round(w / 230))} min read`, n && `saved ${clock(new Date(n.updated))}`].filter(Boolean).map((t, i) => Object.assign(document.createElement('span'), { textContent: t })));
  requestAnimationFrame(() => paintReadbar());
}

function grow() {
  if (state.mode !== 'source') return;
  const top = el.panes.scrollTop;
  el.editor.style.height = 'auto';
  el.editor.style.height = el.editor.scrollHeight + 'px';
  el.panes.scrollTop = top;
}

export function commit() {
  commitSplit();
  commitPeek();
  clearTimeout(commitTimer);
  commitTimer = 0;
  const n = store.notes.get(loaded);
  if (n && el.editor.value !== base && el.editor.value !== n.body) {
    base = el.editor.value;
    const w = countWords(el.editor.value), delta = w - (statsBody === n.body ? wordsNow : countWords(n.body));
    if (delta > 0) addWords(delta);
    store.update(n.id, { body: el.editor.value }, { silent: true });
    paintTabs();
    paintMeta(n);
    paintRail(n);
    paintStats(n.body, w);
    refreshList();
  }
}

export function clearView() {
  clearTimeout(commitTimer);
  commitTimer = 0;
  if (split) { clearTimeout(split.timer); split = null; el.canvas.classList.remove('split', 'stack'); el.panes2.hidden = true; live.setSource('', el.live2); }
  loaded = null;
  if (peek) { clearTimeout(peek.timer); peek = null; $('peek').hidden = true; live.setSource('', el.peek); }
  graph.close();
  closeHistory();
  closeTodos();
  closeCalendar();
  closePalette();
  reminders.clear();
  rec?.abort();
  closeCtx();
  $('td-list').innerHTML = $('cal-day').innerHTML = el.pList.innerHTML = $('h-list').innerHTML = $('h-diff').innerHTML = el.ctx.innerHTML = ctxSub.innerHTML = '';
  for (const b of document.querySelectorAll('.hc-body')) b.innerHTML = '';
  picked.clear();
  facts.clear();
  state.tabs = [];
  state.active = null;
  paintTabs();
  loadActive();
  refreshList();
}

function onInput(record = true) {
  statsSoon();
  grow();
  if (record) {
    if (!hist.timer) { hist.undo.push(hist.last); hist.redo = []; if (hist.undo.length > 200) hist.undo.shift(); }
    clearTimeout(hist.timer);
    hist.timer = setTimeout(() => { hist.timer = 0; hist.last = el.editor.value; }, 600);
  }
  clearTimeout(commitTimer);
  commitTimer = setTimeout(commit, 180);
  scheduleGutter();
  posSoon();
  if (!el.findbar.hidden) { $('src-hl').hidden = true; clearTimeout(find.timer); find.timer = setTimeout(() => runFind(true), 250); }
}

function undoRedo(dir) {
  if (!loaded || isLocked(loaded)) return;
  if (hist.timer) { clearTimeout(hist.timer); hist.timer = 0; hist.last = el.editor.value; }
  const [from, to] = dir < 0 ? [hist.undo, hist.redo] : [hist.redo, hist.undo];
  if (!from.length) return;
  to.push(el.editor.value);
  const v = hist.last = from.pop();
  el.editor.value = v;
  if (state.mode === 'live') live.restore(v);
  onInput(false);
  paintRail(store.notes.get(loaded));
}

const paneHist = new WeakMap();
function paneRecord(host, prev) {
  let h = paneHist.get(host);
  if (!h) paneHist.set(host, h = { undo: [], redo: [], timer: 0 });
  if (!h.timer) { h.undo.push(prev); h.redo = []; if (h.undo.length > 200) h.undo.shift(); }
  clearTimeout(h.timer);
  h.timer = setTimeout(() => { h.timer = 0; }, 600);
}

function paneUndo(host, dir) {
  const cur = host === el.live2 ? split : peek, h = paneHist.get(host);
  if (!cur || !h || isLocked(cur.id)) return;
  clearTimeout(h.timer);
  h.timer = 0;
  const [from, to] = dir < 0 ? [h.undo, h.redo] : [h.redo, h.undo];
  if (!from.length) return;
  to.push(cur.src);
  cur.src = from.pop();
  live.restore(cur.src, host);
  clearTimeout(cur.timer);
  cur.timer = setTimeout(host === el.live2 ? commitSplit : commitPeek, 180);
}

function insertKind(kind) {
  if (!loaded) return;
  if (isLocked(loaded)) return toast('This note is locked');
  if (state.mode === 'live') {
    if (!live.hasCaret()) live.focus(true);
    return kind === 'tag' ? live.insert('#') : kind === 'br' ? live.lineBreak() : live.format(kind);
  }
  el.editor.focus();
  if (kind === 'tag') {
    el.editor.setRangeText('#', el.editor.selectionStart, el.editor.selectionEnd, 'end');
    return onInput();
  }
  runFormat(kind);
}

let heads = [];

let miniHeads = [], miniT = 0;

function headsOf(body) {
  const out = [];
  let fence = false;
  body.split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.+)$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2].trim(), line: i });
  });
  return out;
}

function paintMini(n) {
  clearTimeout(miniT);
  miniT = setTimeout(() => {
    const box = $('minitoc');
    miniHeads = n && !state.rail && !isMobile() ? headsOf(n.body) : [];
    box.hidden = miniHeads.length < 3;
    if (box.hidden) return;
    box.querySelector('.mt-bars').innerHTML = miniHeads.map(h => `<i class="lv${h.level}"></i>`).join('');
    box.querySelector('.mt-list').innerHTML = miniHeads.map(h => `<a class="lv${h.level}" data-line="${h.line}">${escapeHtml(h.text.replace(/\\/g, ''))}</a>`).join('');
    markMini();
  }, 150);
}

function markMini() {
  const box = $('minitoc');
  if (box.hidden || state.mode !== 'live') return;
  const top = el.panes.getBoundingClientRect().top + 90;
  const blocks = [...el.live.children].filter(b => /^h[1-6]$/.test(b.dataset.k) && b.textContent.replace(/​/g, '').trim());
  let cur = 0;
  blocks.forEach((b, i) => { if (b.getBoundingClientRect().top <= top) cur = i; });
  [box.querySelector('.mt-bars').children, box.querySelector('.mt-list').children].forEach(list => [...list].forEach((x, i) => x.classList.toggle('on', i === cur)));
}

function paintRail(n) {
  paintMini(n);
  reminders.paint();
  if (!state.rail) return;
  if (!n) {
    el.outline.innerHTML = el.noteTags.innerHTML = el.linksOut.innerHTML = el.backlinks.innerHTML = '<span class="none">—</span>';
    el.noteInfo.innerHTML = '';
    el.blHead.textContent = 'Backlinks';
    $('um-sec').hidden = $('att-sec').hidden = true;
    heads = [];
    return;
  }
  heads = [];
  let fence = false;
  n.body.split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.+)$/.exec(line);
    if (m) heads.push({ level: m[1].length, text: m[2].trim(), line: i });
  });
  el.outline.innerHTML = heads.length
    ? heads.map(h => `<a class="lv${h.level}" data-line="${h.line}">${escapeHtml(h.text)}</a>`).join('')
    : '<span class="none">No headings</span>';

  const files = [...new Map([...n.body.matchAll(/\[([^\]\n]*)\]\(att:([a-f0-9]{24}\.bin)\)/g)].map(m => [m[2], m[1] || 'file'])).entries()];
  $('att-sec').hidden = !files.length;
  $('att-head').textContent = files.length > 1 ? `Attachments · ${files.length}` : 'Attachments';
  $('att-list').innerHTML = files.map(([id, name]) => `<div class="um"><button class="lk" data-file="${id}" data-name="${escapeAttr(name)}" title="Save ${escapeAttr(name)}">${CLIP}<span>${escapeHtml(name)}</span></button><button class="um-link" data-unfile="${id}" title="Remove from this note">Remove</button></div>`).join('');

  el.noteTags.innerHTML = n.tags.length
    ? n.tags.map(t => `<button class="tg" data-tag="${escapeAttr(t)}" style="--h:${hue(t)}">${escapeHtml(t)}</button>`).join('')
    : '<span class="none">No tags</span>';

  el.linksOut.innerHTML = n.links.length
    ? n.links.map(l => `<button class="lk${store.byTitle(l) ? '' : ' missing'}" data-link="${escapeAttr(l)}">${OUT}<span>${escapeHtml(l)}</span></button>`).join('')
    : '<span class="none">None</span>';

  const back = store.backlinks(n.id);
  el.blHead.textContent = back.length ? `Backlinks · ${back.length}` : 'Backlinks';
  el.backlinks.innerHTML = back.length
    ? back.map(b => `<button class="lk" data-id="${b.id}">${BACK}<span>${escapeHtml(b.title)}</span></button>`).join('')
    : '<span class="none">None</span>';

  const um = mentions(n);
  $('um-sec').hidden = !um.length;
  $('um-head').textContent = `Unlinked mentions · ${um.length}`;
  $('mentions').innerHTML = um.map(o => `<div class="um"><button class="lk" data-id="${o.id}">${BACK}<span>${escapeHtml(o.title)}</span></button><button class="um-link" data-mention="${o.id}" title="Turn the first mention in ${escapeAttr(o.title)} into a link">Link</button></div>`).join('');

  el.noteInfo.innerHTML = [
    ['Created', (d => d.getDate() + ' ' + d.toLocaleDateString('en-US', { month: 'short' }))(new Date(n.created || n.updated))],
    ['Words', num(countWords(n.body))],
    ['Blocks', num(live.blockCount(n.body))],
    ['Revision', num(n.rev || 1)],
    ['Folder', n.folder ? escapeHtml(n.folder) : '—'],
  ].map(([k, v]) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`).join('');
  paintRailVersions(n);
  markOutline();
}

const mentionRe = t => new RegExp('(?<![\\p{L}\\p{N}_#/])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}_])', 'giu');

function mentionAt(body, re) {
  let off = 0, fence = false;
  for (const [i, line] of body.split('\n').entries()) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && !(i === 0 && /^#\s/.test(line))) {
      for (const m of line.matchAll(re)) {
        const pre = line.slice(0, m.index);
        if (pre.lastIndexOf('[') > pre.lastIndexOf(']') || (pre.match(/`/g) || []).length % 2 || /\]\([^)]*$|(?:https?:\/\/|www\.)\S*$/.test(pre)) continue;
        return { at: off + m.index, text: m[0] };
      }
    }
    off += line.length + 1;
  }
  return null;
}

let ment = { key: '', at: 0, list: [] };
function mentions(n) {
  const t = n.title.trim();
  if (t.length < 3 || t === 'Untitled' || isTemplate(n)) return [];
  const key = n.id + '\n' + t;
  if (ment.key === key && Date.now() - ment.at < 3000) return ment.list;
  const re = mentionRe(t), linked = new Set(store.backlinks(n.id).map(b => b.id));
  const list = search.having(search.tokenize(t)).map(id => store.notes.get(id))
    .filter(o => o && !o.deleted && o.id !== n.id && !linked.has(o.id) && !store.isTemplate(o) && mentionAt(o.body, re))
    .sort((a, b) => b.updated - a.updated).slice(0, 20);
  ment = { key, at: Date.now(), list };
  return list;
}

export function addFiles(md, node) {
  const id = node === el.live2 ? split?.id : loaded, n = store.notes.get(id);
  if (!n) return;
  commit();
  store.update(id, { body: store.notes.get(id).body.replace(/\s+$/, '') + '\n\n' + md + '\n' });
  reload();
  toast('Attached — it’s under Attachments in the side panel', 4000, state.rail ? undefined : { label: 'Show', run: () => toggleRail(true) });
}

function unfile(fid) {
  const n = store.notes.get(loaded);
  if (!n) return;
  if (isLocked(n.id)) return toast('This note is locked');
  commit();
  const old = store.notes.get(n.id).body, ref = new RegExp('\\[[^\\]\\n]*\\]\\(att:' + fid.replace('.', '\\.') + '\\)', 'g'), out = [];
  for (const l of old.split('\n')) {
    const t = l.includes('(att:' + fid + ')') ? l.replace(ref, '').trimEnd() : l;
    if (t.trim() || t === l) out.push(t);
    else if (out.length && !out[out.length - 1].trim()) out.pop();
  }
  store.update(n.id, { body: out.join('\n') });
  reload();
  toast('Attachment removed', 5000, { label: 'Undo', run: () => { store.update(n.id, { body: old }); reload(); } });
}

function linkMention(id) {
  const n = store.notes.get(loaded), o = store.notes.get(id), hit = n && o && mentionAt(o.body, mentionRe(n.title.trim()));
  if (!hit) return;
  if (store.meta(o).locked) return toast(`${o.title} is locked`);
  const t = n.title.trim();
  if (split?.id === id) commitSplit();
  store.update(id, { body: o.body.slice(0, hit.at) + (hit.text === t ? `[[${t}]]` : `[[${t}|${hit.text}]]`) + o.body.slice(hit.at + hit.text.length) });
  if (split?.id === id) loadSplit();
  ment.key = '';
  paintRail(n);
  toast(`Linked from ${o.title}`);
}

function markOutline() {
  if (!state.rail || !heads.length) return;
  const line = state.mode === 'live' ? live.caretLine()
    : document.activeElement === el.editor ? el.editor.value.slice(0, el.editor.selectionStart).split('\n').length - 1 : -1;
  let cur = -1;
  for (const h of heads) if (h.line <= line) cur = h.line;
  for (const a of el.outline.children) a.classList.toggle('cur', +a.dataset.line === cur);
}

export function followLink(title, side = false) {
  let n = store.byTitle(title);
  const tap = !!n && docked(), from = state.active;
  if (!n) { n = store.create({ body: `# ${title}\n\n`, folder: fixedDir() }); stubs.set(n.id, n.body); toast(`Created “${title}”`); }
  if (side && !isPhone() && !SOLO && n.id !== loaded) return openSplit(n.id);
  if (tap) document.activeElement?.blur();
  openNote(n.id, { focus: !tap });
  if (isPhone() && !SOLO && from && from !== n.id) layerPush('link', { from, to: n.id });
}

export function filterTag(tag) {
  const from = isPhone() && !SOLO && !state.side && state.active;
  setScope('tagged');
  state.tags.clear();
  state.tags.add(tag);
  el.q.value = '';
  state.query = '';
  refreshList();
  toggleSide(true);
  if (from) layerPush('link', { from });
}

export function showAllNotes() {
  setScope('all');
  toggleSide(true);
}

export function showTemplates() {
  if (!el.settings.hidden) closeSettings();
  setScope('templates');
  toggleSide(true);
}

function setScope(scope) {
  state.scope = scope;
  picked.clear();
  if (scope !== 'tagged') state.tags.clear();
  el.list.scrollTop = 0;
  refreshList();
  saveUI();
}

export function setMode(mode, save = true) {
  commit();
  state.mode = mode === 'source' ? 'source' : 'live';
  el.panes.className = 'panes ' + state.mode;
  for (const b of el.modes.children) b.classList.toggle('on', b.dataset.mode === state.mode);
  hideBubble();
  if (state.mode === 'live') live.setSource(el.editor.value); else grow();
  if (!el.findbar.hidden) runFind();
  scheduleGutter();
  paintStatus();
  paintSettings();
  if (save) saveUI();
}

// The inspector gives way when a window gets too small for both panes, and comes back when it grows again.
let railBack = false;
function fitPanes() {
  if (isMobile()) return;
  if (!ROOMY.matches && state.rail && state.side) { toggleRail(false, false); railBack = true; }
  if (!ROOMY.matches) return;
  if (state.side !== (deskSide ?? true)) toggleSide(deskSide ?? true, false);
  if (railBack) { railBack = false; toggleRail(true, false); }
}

export function toggleRail(force, save = true) {
  state.rail = force === undefined ? !state.rail : force;
  if (save) railBack = false;
  if (state.rail && !ROOMY.matches && state.side) toggleSide(false, false);
  el.app.classList.toggle('no-rail', !state.rail);
  el.railBtn.classList.toggle('on', state.rail);
  el.railBtn.title = (state.rail ? 'Hide' : 'Show') + ' inspector';
  if (isMobile()) state.rail ? layerPush('rail') : layerPop('rail');
  paintRail(store.notes.get(state.active));
  paintSettings();
  if (save) saveUI();
}

let deskSide = null;
export function toggleSide(force, save = true) {
  state.side = force === undefined ? !state.side : force;
  if (!isMobile() && (save || ROOMY.matches)) deskSide = state.side;
  el.app.classList.toggle('no-side', !state.side);
  el.sideBtn.classList.toggle('on', state.side);
  el.sideBtn.title = keyHint((state.side ? 'Hide' : 'Show') + ' sidebar', 'sidebar');
  navOn('notes', state.side);
  if (state.side && !ROOMY.matches && state.rail) toggleRail(false, false);
  if (state.side && isMobile()) closeSheet();
  if (state.side && isPhone()) document.activeElement?.closest?.('#live, #live2, #editor')?.blur();
  if (state.side && isPhone() && loaded) {
    const id = loaded;
    commit();
    discard(id);
    if (!store.notes.has(id)) {
      if (state.active === id) state.active = null;
      paintTabs();
      loadActive();
      refreshList();
    }
  }
  if (isPhone()) state.side ? layerPop('note') : layerPush('note');
  else if (isMobile()) state.side ? layerPush('side') : layerPop('side');
  if (state.side) requestAnimationFrame(paintRows);
  if (save) saveUI();
}

const dark = matchMedia('(prefers-color-scheme: dark)');
dark.addEventListener('change', () => state.theme === 'system' && applyTheme());

const applyTheme = () => window.natinoTheme.apply(state.theme, spaces.current()?.accent || state.accent);

export function setAccent(a) {
  a = window.natinoTheme.accent(a);
  if (spaces.on()) { spaces.current().accent = a; spaces.save(); paintSpace(); } else state.accent = a;
  applyTheme();
  paintSettings();
  saveUI();
}

export function setTheme(t) {
  state.theme = t;
  applyTheme();
  paintSettings();
  saveUI();
}

const schemeNames = { system: 'System', ...Object.fromEntries(Object.entries(SCHEMES).map(([k, [name]]) => [k, name])) };
const pickScheme = () => openPicker('Colour scheme…', Object.entries(schemeNames).map(([k, name]) => ({ dot: SCHEMES[k]?.[5] || 'var(--ink-3)', label: name, sub: k === state.theme ? 'Current' : k === 'system' ? 'Follows your operating system' : SCHEMES[k][1] ? 'Dark' : 'Light', run: () => setTheme(k) })));

// Phones, and touch tablets up to 900px. A window with a mouse has the desktop layout down to 701px; css/app.css uses the same two queries.
const NARROW = matchMedia('(max-width: 700px), (max-width: 900px) and (pointer: coarse), (max-width: 900px) and (pointer: none)');
const isMobile = () => NARROW.matches;
// Below this a desktop window has room for the sidebar or the inspector beside the note, not both.
const ROOMY = matchMedia('(min-width: 901px)');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const NOTE_IN = [{ opacity: .35, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }];
const isPhone = () => matchMedia('(max-width: 700px)').matches;

export const ago = ts => {
  const s = Math.max(0, (Date.now() - ts) / 1000 | 0), m = s / 60 | 0, h = m / 60 | 0;
  return s < 5 ? 'just now' : s < 60 ? s + 's ago' : m < 60 ? m + 'm ago' : h < 24 ? h + 'h' + (m % 60 ? ' ' + m % 60 + 'm' : '') + ' ago' : (h / 24 | 0) + 'd ago';
};

let syncTick = 0;
let syncArgs = null;
export const repaintSync = () => syncArgs && setSyncState(...syncArgs);
export function setSyncState(stateName, label, at = 0) {
  syncArgs = [stateName, label, at];
  el.syncBtn.dataset.state = stateName;
  $('m-title').dataset.sync = stateName;
  $('m-title').title = 'Open notes · ' + label;
  const local = stateName === 'off' && label === 'Local only';
  const paint = () => {
    const saved = +localStorage.getItem('npplus.last-export') || 0;
    const [head, ...rest] = (at ? label + ' · ' + ago(at) : local ? `Local, ${saved ? 'backed up ' + ago(saved) : 'no backup'}` : label).split(' · ');
    el.syncLabel.innerHTML = `<b>${escapeHtml(head)}</b>${rest.length ? '<span> · ' + escapeHtml(rest.join(' · ')) + '</span>' : ''}`;
    el.syncBtn.title = el.syncLabel.textContent + ' — sync settings';
    el.syncBtn.setAttribute('aria-label', 'Sync: ' + el.syncLabel.textContent);
  };
  paint();
  clearInterval(syncTick);
  if (at || local) syncTick = setInterval(paint, at ? 5000 : 60000);
}

let focusStart = 0;
let focusTimer = 0;

export function toggleFocus(on = !el.app.classList.contains('focus')) {
  commit();
  el.app.classList.toggle('focus', on);
  hideBubble();
  closeSettings();
  clearInterval(focusTimer);
  if (on) {
    focusStart = Date.now();
    tickFocus();
    focusTimer = setInterval(tickFocus, 1000);
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  requestAnimationFrame(() => { grow(); paintRows(); });
}

function tickFocus() {
  const s = Math.floor((Date.now() - focusStart) / 1000);
  const p = v => String(Math.floor(v)).padStart(2, '0');
  const span = el.panes.scrollHeight - el.panes.clientHeight;
  el.fWords.textContent = `${num(wordsNow)} words`;
  el.fTime.textContent = `session ${p(s / 3600)}:${p(s / 60 % 60)}:${p(s % 60)}`;
  el.fProg.style.width = (span > 0 ? el.panes.scrollTop / span * 100 : 100) + '%';
}

function findSetting(raw, keep) {
  const q = raw.trim();
  el.settings.classList.toggle('finding', !!q);
  if (!q) {
    for (const r of el.settings.querySelectorAll('.nomatch')) r.classList.remove('nomatch');
    $('set-none').hidden = true;
    for (const b of $('dlg-nav').querySelectorAll('.dnav')) b.classList.toggle('on', b.dataset.pane === curPane);
    for (const p of el.settings.querySelectorAll('.dlg-pane')) p.hidden = p.dataset.pane !== curPane;
    return findKey();
  }
  for (const b of $('dlg-nav').querySelectorAll('.dnav')) b.classList.remove('on');
  let any = 0;
  for (const p of el.settings.querySelectorAll('.dlg-pane')) {
    const n = filterRows(p, raw);
    p.hidden = !n || (p.dataset.pane === 'desktop' && $('desk-nav').hidden);
    any += !p.hidden;
  }
  $('set-none').hidden = !!any;
  if (!keep) for (const e of el.settings.querySelectorAll('.dlg-body, .dlg-panes')) e.scrollTop = 0;
}

let curPane = 'general';
export function openSettings(pane) {
  commit();
  const home = !pane && isPhone();
  curPane = pane ||= 'general';
  if (el.settings.classList.contains('finding')) { $('set-find').value = ''; findSetting(''); }
  $('key-find').value = '';
  if (el.settings.hidden) layerPush('settings');
  if (isPhone()) home ? layerPop('set-pane') : layerSet('set-pane', pane);
  el.settings.hidden = false;
  navOn('settings', true);
  el.settings.classList.toggle('home', home);
  for (const b of $('dlg-nav').querySelectorAll('.dnav')) b.classList.toggle('on', b.dataset.pane === pane);
  for (const p of el.settings.querySelectorAll('.dlg-pane')) p.hidden = p.dataset.pane !== pane;
  $('set-title').textContent = home || !isPhone() ? 'Settings' : $('dlg-nav').querySelector('.dnav.on span').textContent;
  for (const e of el.settings.querySelectorAll('.dlg-body, .dlg-panes')) e.scrollTop = 0;
  paintSettings();
  onPane(pane);
  if (pane === 'shortcuts' && !isMobile() && !matchMedia('(pointer: coarse)').matches) $('key-find').focus();
}

function cardRows(root) {
  let card = null;
  for (const c of [...root.children]) {
    if (c.matches('.sgroup, .pane-head, .key-bar, .keymap, .key-none')) { card = null; continue; }
    if (c.querySelector(':scope > .sgroup')) { card = null; cardRows(c); continue; }
    if (!card) { card = document.createElement('div'); card.className = 'scard'; c.before(card); }
    card.append(c);
  }
}

let onPane = () => {};
export const setPaneHook = fn => (onPane = fn);

function bareGroups() {
  for (const c of el.settings.querySelectorAll('.scard')) {
    const g = c.previousElementSibling;
    if (g?.classList.contains('sgroup')) g.classList.toggle('bare', ![...c.children].some(n => !n.hidden));
  }
}

export const closeSettings = () => { el.settings.hidden = true; navOn('settings', false); layerPop('settings'); guardTap(); };

let tapGuard = 0;
const guardTap = () => { if (isMobile()) tapGuard = Date.now() + 450; };
addEventListener('click', e => {
  if (Date.now() > tapGuard || e.target.closest?.('.overlay:not([hidden]), .sheet:not([hidden]), #ctxmenu, .mnav')) return;
  e.preventDefault();
  e.stopPropagation();
}, true);

export function paintSettings() {
  if (el.settings.hidden) return;
  for (const b of el.settings.querySelectorAll('[data-pref]')) b.classList.toggle('off', !state[b.dataset.pref]);
  $('ws-on').classList.toggle('off', !spaces.enabled());
  $('ws-row').hidden = !spaces.enabled();
  $('ws-list').textContent = spaces.all.length ? spaces.list().map(s => s.name).join(', ') + ` · switch from the title bar${wsKeys() ? ` or with ${wsKeys()}` : ''}.` : 'None yet.';
  for (const b of $('set-mode').children) b.classList.toggle('on', b.dataset.mode === state.mode);
  for (const b of $('set-theme').querySelectorAll('button')) { b.classList.toggle('on', b.dataset.theme === state.theme); b.setAttribute('aria-pressed', b.dataset.theme === state.theme); }
  const acc = hexOf(spaces.current()?.accent || state.accent);
  if (document.activeElement !== $('set-accent')) $('set-accent').value = acc;
  $('set-accent-hex').textContent = acc.toUpperCase();
  const cur = spaces.current()?.accent || state.accent;
  for (const b of $('set-swatches').children) b.classList.toggle('on', b.dataset.acc === cur || hexOf(b.dataset.acc).toLowerCase() === String(cur).toLowerCase());
  $('set-accent-reset').hidden = (spaces.current()?.accent || state.accent) === 'vermilion';
  for (const b of $('set-dense').children) b.classList.toggle('on', b.dataset.dense === state.dense);
  $('set-sort').value = state.sort;
  $('set-group').value = state.group;
  $('set-size').textContent = state.size + ' px';
  $('set-face').value = state.face;
  $('set-spacing').value = state.spacing;
  $('set-start').value = state.start;
  const tpls = store.live().filter(isTemplate).sort((a, b) => a.title.localeCompare(b.title));
  for (const [id, keep] of [['set-new-tpl', 1], ['set-daily-tpl', 2]]) {
    const sel = $(id), v = id === 'set-new-tpl' ? state.newTpl : state.dailyTpl;
    [...sel.options].slice(keep).forEach(o => o.remove());
    tpls.forEach(n => sel.add(new Option(n.title.replace(/[\s·:-]*\{\{[^}]*\}\}/g, '').replace(/[\s·:-]+$/, '') || n.title, n.id)));
    sel.value = [...sel.options].some(o => o.value === v) ? v : sel.options[0].value;
  }
  const dirs = $('set-new-dir'), fixed = fixedDir();
  [...dirs.options].slice(2).forEach(o => o.remove());
  for (const [f] of allFolders()) if (f !== spaces.root() && !/^Templates(\/|$)/.test(f)) dirs.add(new Option(spaces.rel(f).replaceAll('/', ' / '), spaces.rel(f)));
  dirs.value = fixed === undefined ? '' : state.newDir;
  if (document.activeElement !== $('set-daily-dir')) $('set-daily-dir').value = state.dailyDir;
  const loose = looseDaily().length;
  $('daily-move').hidden = !loose;
  $('daily-move').textContent = `Move ${num(loose)} older one${loose === 1 ? '' : 's'} there`;
  $('set-lang').value = state.spellLang;
  if (document.activeElement !== $('set-ignore')) $('set-ignore').value = state.ignore.join(', ');
  const n = store.live().length;
  $('set-index').textContent = `${num(n)} notes · ${num(store.tagCounts().length)} tags`;
  $('about-build').textContent = BUILD;
  $('about-change').textContent = CHANGE;
  $('about-sub').textContent = `Build ${BUILD}`;
  $('about-notes').textContent = num(n);
  $('about-trash').textContent = num(store.trashed().length);
  $('about-tags').textContent = num(store.tagCounts().length);
  const perm = window.__TAURI__ ? 'desk' : 'Notification' in window ? Notification.permission : 'none';
  $('rem-perm').textContent = { desk: 'Shown as system notifications. Windows or macOS asks once, the first time one is due.', granted: 'On for this browser.', denied: 'Blocked. Allow notifications for this site in the browser’s site settings, or you only get the in-app toast.', default: 'Not allowed yet, so a due reminder only shows as a toast inside Natino.', none: 'This browser has no notifications, so a due reminder only shows as a toast inside Natino.' }[perm];
  $('rem-allow').hidden = perm !== 'default';
  paintKeymap();
}

function tryPhrase(raw) {
  const s = remind.fixAt(raw.trim()).replace(/^@?remind\s+/i, ''), ev = /^@?every\s+/i.test(s), p = s.replace(/^@?every\s+/i, '');
  if (!p) return '';
  const at = !ev && remind.phrase(p), r = !at && remind.every(p), fix = remind.corrections(p).map(([a, b]) => `“${a}” as “${b}”`).join(', ');
  return at ? `Reminds you ${remind.nice(at.at)}${at.rest ? ` · “${at.rest}”` : ''}${fix ? ` · read ${fix}` : ''}` : r ? `Repeats ${r.label}, on a to-do with @every${fix ? ` · read ${fix}` : ''}` : 'Natino doesn’t understand that one. Try a word from the list below.';
}

let recording = null;

const KEY_AREAS = [
  ['find', 'Search and commands'], ['notes', 'Notes'], ['tabs', 'Tabs and split view'], ['go', 'Getting around'],
  ['view', 'View'], ['edit', 'Editing'], ['format', 'Formatting'], ['list', 'Note list'], ['typing', 'While typing in Live'],
];
const AREA_OF = {
  palette: 'find', switch: 'find', search: 'find', 'search-all': 'find', find: 'find', help: 'find',
  new: 'notes', today: 'notes', 'prev-day': 'notes', 'next-day': 'notes', quick: 'notes', save: 'notes', 'open-file': 'notes', pin: 'notes', lock: 'notes', 'move-note': 'notes', 'label-note': 'notes', 'tag-note': 'notes', history: 'notes',
  'close-tab': 'tabs', 'reopen-tab': 'tabs', 'next-tab': 'tabs', 'prev-tab': 'tabs', tabs: 'tabs', split: 'tabs',
  back: 'go', forward: 'go', home: 'go', tasks: 'go', calendar: 'go', tidy: 'go', graph: 'go', workspace: 'go', settings: 'go',
  mode: 'view', reading: 'view', focus: 'view', sidebar: 'view', wrap: 'view', lines: 'view',
  'clear-format': 'format',
};
const KEYS_FIXED = [
  ['find', 'Palette: commands only', 'Start what you type with >.', [['>']]],
  ['find', 'Palette: Notes · Text · Commands', 'Switch what the palette searches.', [['Tab']]],
  ['find', 'Narrow a search', 'To a folder, a tag, notes with to-dos, or a date. It offers what fits as you type.', [['in:'], ['#'], ['has:'], ['edited:']]],
  ['find', 'Palette: open in a new tab', '', [['Ctrl', 'Enter']]],
  ['tabs', 'Jump to tab', '', [['Alt', '1–9']]],
  ['edit', 'Undo / redo', '', [['Ctrl', 'Z'], ['Ctrl', 'Shift', 'Z']]],
  ['edit', 'Move line or block up / down', '', [['Alt', 'ArrowUp'], ['Alt', 'ArrowDown']]],
  ['edit', 'Duplicate line or block', '', [['Ctrl', 'D']]],
  ['edit', 'Paste as plain text', 'Exactly the copied characters: no formatting, links or markdown.', [['Ctrl', 'Shift', 'V']]],
  ['edit', 'Select blocks', 'Esc selects the block you are in (Ctrl+L too, and again to add the next one). Then ↑ ↓ move, Shift extends, Alt+↑ ↓ moves them, Tab indents, Delete, Ctrl+C / X / D, Enter or typing goes back to editing.', [['Esc'], ['Ctrl', 'L']]],
  ['format', 'Bold / italic', '', [['Ctrl', 'B'], ['Ctrl', 'I']]],
  ['format', 'Wrap in [[link]]', '', [['Ctrl', 'Shift', 'K']]],
  ['format', 'Wrap selection', 'Type * ** ` ~ = ( [ or " with text selected.', []],
  ['list', 'Single keys with the list focused', 'j / k move (Shift adds to the selection), Enter opens, e rename, p pin, a archive, x trash, m move to folder, l color label, t add a tag, v open in split. They act on the selected notes when there are any.', [['ArrowDown'], ['Tab']]],
  ['typing', 'Blocks', 'Headings, lists, table, image, template… On a touch screen, tap with two fingers.', [['/']]],
  ['typing', 'Link to a note', '', [['[[']]],
  ['typing', 'Tag', '', [['#']]],
  ['typing', 'Emoji', 'Or type the whole name, like :tada:', [[':']]],
  ['typing', 'Snippet from a template', '', [[';']]],
  ['typing', 'Date, or a reminder', 'Today, tomorrow, a weekday, now, or Remind me…. A date typed after @ (@fri 3pm) is offered as a reminder. See Reminders for the words @remind understands.', [['@']]],
  ['typing', 'Heading', '## and ### for smaller ones.', [['#', 'Space']]],
  ['typing', 'Bulleted / numbered list', '', [['-', 'Space'], ['1.', 'Space']]],
  ['typing', 'To-do', '', [['[]', 'Space']]],
  ['typing', 'Quote', '', [['>', 'Space']]],
  ['typing', 'Code block / divider', '', [['```'], ['---']]],
];
const KEYWORD = { cmd: 'ctrl', command: 'ctrl', control: 'ctrl', ctl: 'ctrl', '⌘': 'ctrl', '⌃': 'ctrl', option: 'alt', opt: 'alt', '⌥': 'alt', '⇧': 'shift', '↑': 'up', arrowup: 'up', '↓': 'down', arrowdown: 'down', '←': 'left', arrowleft: 'left', '→': 'right', arrowright: 'right', '↵': 'enter', return: 'enter', escape: 'esc', del: 'delete' };
const keyWords = s => [...new Set(search.fold(String(s)).replace(/[⌘⌃⌥⇧↑↓←→↵]/g, ' $& ').split(/[\s+]+/).filter(Boolean).flatMap(w => w === '1–9' ? [w, ...'123456789'] : KEYWORD[w] || w))];
const keyQuery = raw => {
  const w = keyWords(raw);
  return w.length && (/[+⌘⌃⌥⇧↑↓←→↵]/.test(raw) || /^[^\p{L}\p{N}\s]+$/u.test(raw.trim()) || w.some(x => ['ctrl', 'alt', 'shift'].includes(x))) ? w : null;
};
const keyHit = (combos, kq) => !!kq && combos.some(c => kq.every(w => c.includes(w)));
const combosOf = attr => (attr || '').split('|').filter(Boolean).map(c => c.split(' '));
const keyAttr = combos => combos.map(c => keyWords(c.join(' ')).join(' ')).join('|').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const combosHtml = combos => combos.map(c => keys(c)).join('<i class="kor">/</i>');

function keyAreas() {
  const map = keymap(), split = c => c.split(/\+(?!$)/);
  return KEY_AREAS.map(([a, title]) => [a, title, [
    ...ACTIONS.filter(([id]) => (AREA_OF[id] || 'go') === a).map(([id, label]) => ({
      id, label, note: id === 'quick' ? 'Works even when Natino is in the tray.' : '',
      combos: map[id] ? [id === 'workspace' ? split(map[id]).map((k, i, all) => i === all.length - 1 ? '1–9' : k) : split(map[id])] : [],
    })),
    ...KEYS_FIXED.filter(r => r[0] === a).map(([, label, note, combos]) => ({ label, note, combos })),
  ]]).filter(g => g[2].length);
}

function paintKeymap() {
  const box = $('keymap');
  if (!box || el.settings.hidden) return;
  for (const b of $('key-preset').children) b.classList.toggle('on', b.dataset.preset === state.keys.preset);
  box.innerHTML = keyAreas().map(([a, title, rows]) => {
    const t = a === 'typing' ? '' : ' touch-hide';
    return `<div class="sgroup${t}">${title}</div><div class="scard${t}">${rows.map(r => `<div class="srow item" data-size="sm" data-ctx="${title} shortcuts keyboard keys" data-keys="${keyAttr(r.combos)}"><section class="sinfo"><h3>${escapeHtml(r.label)}</h3>${
      r.note ? `<p>${escapeHtml(r.note)}</p>` : ''}</section><aside class="sctl keys">${!r.id ? combosHtml(r.combos) : `<button class="kbtn${recording === r.id ? ' rec' : ''}" data-key="${r.id}">${
      recording === r.id ? 'Press keys… (Esc cancels, Backspace clears)' : r.combos.length ? keys(r.combos[0]) : '<i>Not set</i>'}</button>`}</aside></div>`).join('')}</div>`;
  }).join('');
  if (el.settings.classList.contains('finding')) findSetting($('set-find').value, true);
  else findKey();
}

function filterRows(root, raw) {
  const q = search.fold(raw.trim()), kq = keyQuery(raw);
  let hits = 0;
  for (const r of root.querySelectorAll('.srow')) {
    const ok = !q || search.fold(r.textContent + ' ' + (r.dataset.ctx || '')).includes(q) || keyHit(combosOf(r.dataset.keys), kq);
    r.classList.toggle('nomatch', !ok);
    hits += ok && !r.closest('[hidden]:not(.dlg-pane)');
  }
  for (const g of root.querySelectorAll('.sgroup')) {
    let hit = !q;
    for (let n = g.nextElementSibling; !hit && n && !n.classList.contains('sgroup') && !n.querySelector('.sgroup'); n = n.nextElementSibling)
      hit = (n.classList.contains('srow') ? [n] : [...n.querySelectorAll('.srow')]).some(r => !r.classList.contains('nomatch'));
    g.classList.toggle('nomatch', !hit);
  }
  return hits;
}

function findKey() {
  const raw = $('key-find').value, pane = $('keymap').closest('.dlg-pane');
  if (el.settings.classList.contains('finding')) return;
  pane.classList.toggle('kfind', !!raw.trim());
  $('key-none').hidden = filterRows($('keymap'), raw) > 0;
}

function sheetGroups() {
  return keyAreas().map(([, title, rows]) => [title, rows.filter(r => r.combos.length || !r.id)]).filter(g => g[1].length);
}

function paintSheetKeys() {
  const raw = $('ks-q').value, q = search.fold(raw.trim()), kq = keyQuery(raw);
  const html = sheetGroups().map(([title, rows]) => {
    const hit = rows.filter(r => !q || search.fold(`${title} ${r.label} ${r.note} ${r.combos.flat().join(' ')}`).includes(q) || keyHit(r.combos.map(c => keyWords(c.join(' '))), kq));
    return hit.length ? `<section><h5>${escapeHtml(title)}</h5><div class="ks-grid">${hit.map(r => `<div class="ks-row"><span><b>${escapeHtml(r.label)}</b>${r.note ? `<i>${escapeHtml(r.note)}</i>` : ''}</span><span class="ks-k">${combosHtml(r.combos)}</span></div>`).join('')}</div></section>` : '';
  }).join('');
  $('ks-list').innerHTML = html || '<p class="ks-none">No shortcut matches.</p>';
}

export function openKeySheet() {
  closePalette();
  $('keysheet').hidden = false;
  layerPush('keys');
  $('ks-q').value = '';
  paintSheetKeys();
  if (!isMobile()) $('ks-q').focus();
}

function closeKeySheet() {
  if ($('keysheet').hidden) return;
  $('keysheet').hidden = true;
  layerPop('keys');
}

function bindKeySheet() {
  $('keysheet').querySelector('.dimall').onclick = closeKeySheet;
  $('ks-close').onclick = closeKeySheet;
  $('ks-q').oninput = paintSheetKeys;
  $('ks-edit').onclick = () => { closeKeySheet(); openSettings('shortcuts'); };
}

function setKey(id, combo) {
  const map = keymap();
  const clash = combo && ACTIONS.find(([other]) => other !== id && map[other] === combo);
  if (clash) state.keys.custom[clash[0]] = '';
  state.keys.custom[id] = combo;
  saveUI();
  paintKeymap();
  paintTabs();
  onKeys();
  if (clash) toast(`${combo} was on “${clash[1]}” — that one is now unset`, 4000);
}

function bindKeymap() {
  $('key-preset').onclick = e => {
    const b = e.target.closest('[data-preset]'), was = state.keys;
    if (!b || b.dataset.preset === was.preset) return;
    const set = keys => { state.keys = keys; saveUI(); paintKeymap(); paintTabs(); onKeys(); };
    set({ preset: b.dataset.preset, custom: {} });
    if (Object.keys(was.custom).length) toast('Your custom shortcuts were cleared', 5000, { label: 'Undo', run: () => set(was) });
  };
  $('key-find').oninput = findKey;
  $('key-find').placeholder = keyText($('key-find').placeholder);
  $('key-sheet').onclick = () => openKeySheet();
  $('key-reset').onclick = () => { state.keys.custom = {}; saveUI(); paintKeymap(); paintTabs(); onKeys(); toast('Shortcuts reset'); };
  $('keymap').onclick = e => {
    const b = e.target.closest('[data-key]');
    if (!b) return;
    recording = recording === b.dataset.key ? null : b.dataset.key;
    paintKeymap();
  };
  addEventListener('keydown', e => {
    if (!recording) return;
    if (el.settings.hidden || !$('keymap').offsetParent) { recording = null; return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    const id = recording;
    if (e.key === 'Escape') { recording = null; return paintKeymap(); }
    if (e.key === 'Backspace' || e.key === 'Delete') { recording = null; return setKey(id, ''); }
    const combo = comboOf(e);
    if (!combo) return;
    if (id === 'quick' && !/Ctrl|Alt/.test(combo)) return toast('A global shortcut needs Ctrl or Alt');
    if (id === 'workspace' && !validCombo(id, combo.replace(/[1-9]$/, '1'))) return toast('Press Ctrl or Alt (plus any others) with a number, like Alt+1');
    if (id === 'workspace') { recording = null; return setKey(id, combo.replace(/[1-9]$/, '1')); }
    recording = null;
    setKey(id, combo);
  }, true);
}

function reindex() {
  const t0 = performance.now();
  search.clear();
  for (const n of store.live()) search.index(n);
  search.drain();
  refreshList();
  toast(`Index rebuilt in ${(performance.now() - t0).toFixed(0)} ms`);
}

function bindSettingsUI() {
  el.settings.querySelector('.dimall').onclick = closeSettings;
  $('set-close').onclick = closeSettings;
  $('dlg-nav').onclick = e => { const b = e.target.closest('.dnav'); if (b) openSettings(b.dataset.pane); };
  $('set-find').oninput = e => findSetting(e.target.value);
  $('set-back').onclick = () => openSettings();
  const adv = on => { el.settings.classList.toggle('adv-on', on); $('adv-on').classList.toggle('off', !on); $('adv-on').setAttribute('aria-checked', on); localStorage.setItem('npplus.adv', on ? '1' : ''); };
  adv(!!localStorage.getItem('npplus.adv'));
  $('adv-on').onclick = () => adv(!el.settings.classList.contains('adv-on'));
  new MutationObserver(bareGroups).observe(el.settings, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  for (const p of el.settings.querySelectorAll('.dlg-pane')) {
    cardRows(p);
    const nav = $('dlg-nav').querySelector(`[data-pane="${p.dataset.pane}"]`);
    const name = nav.querySelector('span').textContent + ' ' + (nav.dataset.also || '') + (p.dataset.pane === 'shortcuts' ? ' keyboard keys' : '');
    let g = '';
    for (const n of p.querySelectorAll('.sgroup, .srow')) if (n.classList.contains('sgroup')) g = n.firstChild.textContent.trim(); else n.dataset.ctx ||= `${name} ${g}`;
  }
  bareGroups();
  $('rem-guide-btn').onclick = e => {
    const open = $('rem-guide').classList.toggle('open');
    e.currentTarget.textContent = open ? 'Hide guide' : 'Show guide';
    e.currentTarget.setAttribute('aria-expanded', open);
    if (open) $('rem-guide').scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  el.settings.addEventListener('click', e => {
    const pref = e.target.closest('[data-pref]');
    if (pref) {
      const k = pref.dataset.pref;
      if (k === 'rail') toggleRail(!state.rail);
      else { state[k] = !state[k]; applyPrefs(); saveUI(); }
      return paintSettings();
    }
    const step = e.target.closest('[data-step]');
    if (step) {
      state.size = Math.min(22, Math.max(12, state.size + +step.dataset.d));
      applyPrefs();
      saveUI();
      return paintSettings();
    }
    const mode = e.target.closest('#set-mode [data-mode]');
    if (mode) return setMode(mode.dataset.mode);
    const theme = e.target.closest('#set-theme [data-theme]');
    if (theme) return setTheme(theme.dataset.theme);
    const dense = e.target.closest('#set-dense [data-dense]');
    if (dense) return setDense(dense.dataset.dense);
    const run = e.target.closest('[data-run]');
    if (!run) return;
    if (run.dataset.run === 'reindex') return reindex();
    if (run.dataset.run === 'focus') return toggleFocus(true);
    onCommand(run.dataset.run);
    paintSettings();
  });
  $('set-face').onchange = e => { state.face = e.target.value; applyPrefs(); saveUI(); };
  $('set-spacing').onchange = e => { state.spacing = e.target.value; applyPrefs(); saveUI(); };
  $('set-start').onchange = e => { state.start = e.target.value; saveUI(); };
  bindMiniCal();
  $('set-new-tpl').onchange = e => { state.newTpl = e.target.value; saveUI(); };
  $('set-new-dir').onchange = e => {
    state.newDir = e.target.value;
    const f = state.newDir && state.newDir !== '/' && [spaces.root(), state.newDir].filter(Boolean).join('/');
    if (f && !extras.includes(f)) { extras.push(f); saveExtras(); }
    saveUI();
    refreshList();
  };
  $('set-daily-tpl').onchange = e => { state.dailyTpl = e.target.value; saveUI(); };
  $('set-daily-dir').onchange = e => { const f = store.folderOf(e.target.value).slice(0, 120); if (!/^Templates(\/|$)/.test(f)) state.dailyDir = f; saveUI(); paintSettings(); };
  $('daily-move').onclick = () => onCommand('daily-folder');
  $('set-lang').onchange = e => { state.spellLang = e.target.value; applyPrefs(); saveUI(); };
  $('set-ignore').onchange = e => setIgnore(e.target.value.split(/[\s,]+/));
  $('rem-try').oninput = e => ($('rem-out').textContent = tryPhrase(e.target.value));
  $('rem-allow').onclick = async () => { await remind.askPermission(); paintSettings(); };
  $('set-theme').innerHTML = Object.entries(schemeNames).map(([k, name]) => `<button data-theme="${k}" title="${name}" aria-label="${name}"><svg viewBox="0 0 60 40">${SCHEMES[k] ? schemeArt(SCHEMES[k]) : schemeArt(SCHEMES.light) + schemeArt(SCHEMES.dark, ' style="clip-path: inset(0 0 0 50%)"')}</svg><span>${name}</span></button>`).join('');
  $('set-accent').oninput = e => window.natinoTheme.apply(state.theme, e.target.value);
  $('set-accent').onchange = e => setAccent(e.target.value);
  $('set-accent-reset').onclick = () => setAccent('vermilion');
  $('set-swatches').onclick = e => e.target.dataset.acc && setAccent(e.target.dataset.acc);
  $('set-sort').onchange = e => setSort(e.target.value);
  $('set-group').onchange = e => setGroup(e.target.value);
  pick.setLayer(() => layerPush('pick'), () => layerPop('pick'));
  pick.enhance();
  bindKeymap();
  bindFind();
  bindNav();
  bindHistory();
  graph.bind();
}

let pItems = [];
let pIndex = 0;

let recent;
try { recent = JSON.parse(localStorage.getItem('npplus.recent') || '[]').filter(id => typeof id === 'string'); } catch { recent = []; }
let pScope = 'all';
const QUICK = [
  ['plus', 'New note', () => onCommand('new')],
  ['note', 'Today', () => onCommand('today')],
  ['template', 'Template', () => onCommand('from-template')],
  ['select', 'Tasks', () => openTodos()],
  ['graph', 'Graph', () => openGraph()],
  ['gear', 'Settings', () => openSettings()],
];
let usedCmds;
try { usedCmds = JSON.parse(localStorage.getItem('npplus.used-cmds') || '[]').filter(l => typeof l === 'string').slice(0, 4); } catch { usedCmds = []; }
const SCOPES = ['all', 'notes', 'text', 'cmds'];

let onRecent = () => {};
export const setRecentHook = fn => (onRecent = fn);
export const recentNotes = (n = 8) => recent.map(id => store.notes.get(id)).filter(x => x && !x.deleted).slice(0, n);

function markRecent(id) {
  if (recent[0] === id) return;
  recent = [id, ...recent.filter(r => r !== id)].slice(0, 50);
  try { localStorage.setItem('npplus.recent', JSON.stringify(recent)); } catch {}
  onRecent();
}

let palFrom = null;
export function openPalette(prefill = '', scope = 'all') {
  if (el.palette.hidden) {
    const a = document.activeElement, sel = getSelection();
    palFrom = a && a !== document.body ? { a, r: sel.rangeCount && a.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null } : null;
  }
  palSel = selText();
  commit();
  hideBubble();
  el.palette.hidden = false;
  layerPush('palette');
  setPalScope(scope, false);
  el.pInput.value = prefill;
  paintPalette();
  el.pInput.focus();
  el.pInput.select();
}

function dismissPalette() {
  const from = palFrom;
  closePalette();
  palFrom = null;
  if (!from?.a.isConnected || el.palette.contains(from.a)) { if (el.palette.contains(document.activeElement)) document.activeElement.blur(); return; }
  from.a.focus({ preventScroll: true });
  if (from.r && from.a.contains(from.r.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(from.r); }
}
const closePalette = () => { el.palette.hidden = true; layerPop('palette'); pickMode = null; el.pScope.hidden = false; $('p-newtab').hidden = false; $('p-enter').textContent = 'open'; el.palette.classList.remove('pop', 'up'); const pal = el.palette.querySelector('.pal'); for (const k of ['left', 'top', 'bottom', '--ax']) pal.style.removeProperty(k); };

function setPalScope(scope, paint = true) {
  pScope = scope;
  el.pInput.placeholder = { all: isPhone() ? 'Find a note or a command' : 'Jump to a note, or type > for commands', notes: isPhone() ? 'Search notes' : 'Search notes · in: folder  # tag  -word  "phrase"  edited:', text: 'Search the text of every note', cmds: 'Run a command' }[scope];
  if (paint) paintPalette();
}
const fileState = id => files.pending(id) ? 'Has changes not in the file yet' : 'File is up to date';
const keys = k => k.map(x => `<kbd>${escapeHtml(MAC && x === 'Ctrl' && k.includes('Tab') ? '⌃' : keyText(String(x)))}</kbd>`).join('');

function commands() {
  const n = store.notes.get(state.active);
  const lk = n && files.of(n.id);
  const go = fn => () => { closePalette(); fn(); };
  return [
    { core: 1, ico: 'plus', label: 'New note', sub: 'Opens in a new tab', keys: kb('new'), run: () => onCommand('new') },
    { ico: 'edit', label: 'Quick capture', sub: 'Jot something into a new note, Today, the to-do inbox or any note', run: () => setTimeout(() => openCapture()) },
    { ico: 'restore', label: 'Upcoming reminders', sub: 'Type @remind tomorrow 9am in any note', run: go(() => onCommand('reminders')) },
    { ico: 'folder', label: 'Manage templates', sub: 'Open the “Templates” folder', run: go(() => onCommand('templates')) },
    { ico: 'plus', label: 'Add starter templates', sub: 'Meeting, Daily, Weekly review, Project, Bug', run: () => onCommand('starter-templates') },
    { core: 1, ico: 'plus', label: 'New note from template…', sub: 'Notes in the “Templates” folder', run: go(() => onCommand('from-template')) },
    { ico: 'search', label: 'Search notes in the sidebar', sub: 'Filters the note list', keys: kb('search'), run: go(focusSearch) },
    n && { core: 1, ico: 'star', label: (n.pinned ? 'Unpin' : 'Pin') + ' this note', sub: n.title, keys: kb('pin'), run: () => onCommand('pin') },
    n && { ico: 'trash', label: 'Move to trash', sub: n.title, run: () => onCommand('delete') },
    n && { ico: 'edit', label: 'Rename note…', sub: n.title, run: go(() => renameNote(n.id)) },
    n && { ico: 'copy', label: 'Duplicate note', sub: n.title, run: () => duplicateNote(n.id) },
    n && navigator.clipboard && { ico: 'link', label: 'Copy link to this note', sub: `[[${n.title}]]`, run: () => navigator.clipboard.writeText(`[[${n.title}]]`).then(() => toast('Copied')) },
    n && { ico: 'x', label: 'Close tab', sub: n.title, keys: kb('close-tab'), run: () => closeTab(n.id) },
    spaces.enabled() && { ico: 'plus', label: 'New workspace…', sub: 'A separate place for work, a project or a persona', run: go(newSpace) },
    ...spaces.list().filter(s => s !== spaces.current()).map(s => ({ ico: 'side', label: `Switch to ${s.name}`, sub: 'Workspace', run: go(() => switchSpace(s.id)) })),
    n && spaces.on() && { ico: 'folder', label: 'Move note to workspace…', sub: n.title, run: () => setTimeout(() => pickSpace([n.id])) },
    { ico: 'folder', label: 'New folder…', sub: 'Use / to nest one inside another', run: go(() => askFolder(currentFolder()).then(f => { if (f) { openDir(f); toggleSide(true); } })) },
    n && { core: 1, ico: 'restore', label: 'Version history', sub: n.title, keys: kb('history'), run: go(() => openHistory()) },
    { core: 1, ico: 'list', label: 'Tasks', sub: 'Every to-do in every note: today, upcoming, all, done', run: go(openTodos) },
    { ico: 'bell', label: 'Reminders', sub: 'See them all, or add one', run: go(openReminders) },
    { ico: 'note', label: 'Calendar', sub: 'Notes made and edited, and to-dos due, by day', run: go(openCalendar) },
    { core: 1, ico: 'restore', label: 'Take a snapshot', sub: 'A copy of every note, kept on this device', run: () => onCommand('snapshot') },
    { ico: 'restore', label: 'Snapshots and backups', sub: 'Put every note back how it was', run: go(() => onCommand('backups')) },
    { ico: 'list', label: 'Select all notes in the list', sub: 'Then trash, pin or move them together', run: go(() => { toggleSide(true); selAct('all'); el.list.focus(); }) },
    lk && { ico: 'down', label: `Save to ${lk.name}`, sub: fileState(n.id), keys: kb('save'), run: () => onCommand('save-file') },
    lk && { ico: 'x', label: `Unlink from ${lk.name}`, sub: 'Keeps the note, forgets the file', run: () => onCommand('unlink-file') },
    n && !SOLO && !isPhone() && { ico: 'up', label: 'Open note in new window', sub: n.title, run: () => onCommand('open-window') },
    n && (window.SpeechRecognition || window.webkitSpeechRecognition) && { ico: 'edit', label: rec ? 'Stop dictating' : 'Dictate into this note', sub: 'Speak; the words go in at the cursor', run: () => setTimeout(toggleDictation) },
    n && navigator.share && { ico: 'up', label: 'Share note…', sub: 'To messages, mail or another app', run: () => shareNote(n.id) },
    n && { ico: 'down', label: 'Export note as Markdown', sub: 'Plain .md file', run: () => onCommand('export-note') },
    n && { ico: 'down', label: 'Export note as PDF', sub: 'Print dialog → Save as PDF', run: () => onCommand('export-pdf') },
    { core: 1, ico: 'side', label: split ? 'Close split view' : 'Split view', sub: split ? '' : 'Two notes side by side', keys: kb('split'), run: () => toggleSplit() },
    split && { ico: 'side', label: state.split.dir === 'stack' ? 'Split side by side' : 'Split top and bottom', run: flipSplit },
    state.tabs.length > 1 && { ico: 'list', label: 'List open tabs', sub: `${state.tabs.length} open`, keys: kb('tabs'), run: go(openTabList) },
    { ico: 'restore', label: 'Reopen closed tab', keys: kb('reopen-tab'), run: reopenTab },
    store.trashed().length && { ico: 'trash', label: 'Empty trash', sub: `${num(store.trashed().length)} notes, permanently`, run: () => onCommand('empty-trash') },
    { ico: 'down', label: 'Export all notes as Markdown', sub: 'A .zip of .md files in their folders', run: () => onCommand('export-md') },
    { ico: 'down', label: 'Export all notes as JSON', sub: 'One file Natino can import again', run: () => onCommand('export-all') },
    { ico: 'up', label: 'Import notes', sub: 'Markdown, text or JSON', run: () => onCommand('import') },
    { core: 1, ico: state.mode === 'live' ? 'source' : 'live', label: state.mode === 'live' ? 'Show Markdown source' : 'Switch to Live preview', sub: 'Editor mode', keys: kb('mode'), run: () => setMode(state.mode === 'live' ? 'source' : 'live') },
    n && { ico: 'live', label: state.reading ? 'Back to editing' : 'Reading view', sub: 'No caret or toolbar, links open with a click', keys: kb('reading'), run: () => toggleReading() },
    { ico: 'focus', label: 'Focus mode', sub: 'Full screen, one block in focus', keys: kb('focus'), run: () => toggleFocus(true) },
    { ico: 'side', label: (state.side ? 'Hide' : 'Show') + ' sidebar', keys: kb('sidebar'), run: () => toggleSide() },
    { ico: 'side', label: 'Show folders', run: () => { toggleSide(true); if (isPhone()) setPhoneView('folders'); toTree(); } },
    { ico: 'rail', label: (state.rail ? 'Hide' : 'Show') + ' inspector', sub: 'Outline, tags, links', run: () => toggleRail() },
    { core: 1, ico: 'theme', label: 'Colour scheme…', sub: schemeNames[state.theme], run: () => setTimeout(pickScheme) },
    { ico: 'list', label: 'Sort, group & rows', sub: 'View options for the note list', run: go(() => { toggleSide(true); requestAnimationFrame(openView); }) },
    { ico: 'list', label: 'Rebuild search index', sub: `${num(store.live().length)} notes`, run: reindex },
    ...window.__TAURI__ ? [
      { ico: 'plus', label: 'Bigger interface', sub: 'Ctrl +', run: () => onCommand('zoom-in') },
      { ico: 'list', label: 'Smaller interface', sub: 'Ctrl −', run: () => onCommand('zoom-out') },
      { ico: 'list', label: 'Reset interface size', sub: 'Ctrl 0', run: () => onCommand('zoom-reset') },
    ] : [],
    { ico: 'plus', label: 'Generate 100 test notes', sub: 'Into a “Test notes” folder, tagged #test-note', run: () => onCommand('seed-test') },
    { ico: 'trash', label: 'Remove test notes', sub: 'Moves generated test notes to the trash', run: () => onCommand('clear-test') },
    { ico: 'sync', label: 'Settings — encryption & sync', sub: 'Passphrase, recovery codes, Firebase', run: () => onCommand('settings') },
    { ico: 'sync', label: 'Check for updates', run: () => onCommand('update') },
    ...DESKTOP ? [] : [{ ico: 'down', label: 'Refresh app files', sub: 'Downloads Natino again, notes stay', run: () => onCommand('update-fresh') }],
    { ico: 'sync', label: 'Set up sync — walkthrough', sub: 'Firebase, step by step', run: () => onCommand('onboard') },
    vaultUnlocked() && { ico: 'lock', label: 'Lock now', sub: 'Clears decrypted notes from memory', run: () => onCommand('lock') },
    { core: 1, ico: 'gear', label: 'Settings', keys: kb('settings'), run: () => openSettings() },
    { core: 1, ico: 'gear', label: 'Keyboard shortcuts', sub: 'Every shortcut, searchable · or press ?', keys: kb('help'), run: () => setTimeout(openKeySheet) },
    { ico: 'gear', label: 'Change keyboard shortcuts', sub: 'Settings › Shortcuts', run: () => openSettings('shortcuts') },
    { ico: 'edit', label: 'Ignore spelling of the selected word', sub: 'Stops it being underlined', run: () => ignoreSelection(palSel) },
    n && state.mode === 'live' && { ico: 'list', label: 'Fold all headings', sub: keyText('Or click left of a heading · Ctrl+Enter on one'), run: () => live.foldAll(true) },
    n && state.mode === 'live' && { ico: 'list', label: 'Unfold all headings', run: () => live.foldAll(false) },
    n && { ico: 'edit', label: goalOf(n.id) ? 'Change word goal…' : 'Set a word goal…', sub: goalOf(n.id) ? `${num(goalOf(n.id))} words` : 'Shows progress under the title', run: () => setTimeout(() => setGoal(n.id)) },
    ...n ? SORTS_LINES.map(([m, label]) => ({ ico: 'list', label, sub: 'The selected lines, or the list the caret is in', run: () => sortLines(m) })) : [],
    n && { ico: 'search', label: 'Find and replace in note', keys: kb('find'), run: go(() => openFind(true)) },
    { ico: 'note', label: 'Insert image or video', sub: 'From your photos or files, into this note', run: () => onCommand('media') },
    { ico: 'note', label: 'Attach a file…', sub: 'Any file (zip, PDF…), kept on this device and copied to your others', run: () => onCommand('attach-file') },
    { ico: 'note', label: 'Open a text or Markdown file', sub: files.canPick() ? `Saves it into Natino · ${kb('save')?.join('+') || 'Save'} writes it back` : 'Saves it into Natino', keys: kb('open-file'), run: () => onCommand('open-file') },
    { core: 1, ico: 'select', label: 'Tidy up', sub: 'Folders for loose notes, copies, look-alike tags, old notes', keys: kb('tidy'), run: go(openTidy) },
    { ico: 'list', label: 'Merge duplicate notes…', sub: 'Finds copies of the same note', run: () => onCommand('merge-copies') },
    { ico: 'up', label: 'Import an Obsidian vault', sub: 'Folders, links, tags and properties', run: () => onCommand('import-obsidian') },
    { core: 1, ico: 'link', label: 'Graph view', sub: 'Notes and the links between them', keys: kb('graph'), run: go(openGraph) },
    n && { ico: 'folder', label: 'Move note to folder', sub: n.folder || 'No folder', keys: kb('move-note'), run: () => setTimeout(() => pickFolder([n.id])) },
    n && { ico: 'list', label: 'Add a tag…', sub: n.tags.map(t => '#' + t).join(' '), keys: kb('tag-note'), run: () => setTimeout(() => pickTag([n.id])) },
    store.tagCounts().length && { ico: 'list', label: 'Rename a tag…', sub: 'In every note that uses it', run: () => setTimeout(() => openPicker('Rename which tag?', store.tagCounts().map(([t, c]) => ({ ico: 'list', label: t, sub: num(c), run: () => renameTag(t) })))) },
    n && (hs => hs.length > 1 && { ico: 'list', label: 'Go to heading…', sub: `${num(hs.length)} in this note`, run: () => setTimeout(() => openPicker('Go to heading…', hs.map(h => ({ ico: 'list', label: h.text, sub: 'H' + h.level, run: () => goLine(h.line) })))) })(headsOf(n.body)),
    { ico: 'source', label: `Word wrap ${state.wrap ? 'off' : 'on'}`, keys: kb('wrap'), run: () => togglePref('wrap') },
    { ico: 'list', label: `Line numbers ${state.lines ? 'off' : 'on'}`, keys: kb('lines'), run: () => togglePref('lines') },
    { core: 1, ico: 'note', label: 'Today’s note', sub: 'One page per day for quick jots', keys: kb('today'), run: () => onCommand('today') },
    { ico: 'note', label: 'Previous daily note', sub: 'The day before this one, or before today', keys: kb('prev-day'), run: () => onCommand('prev-day') },
    { ico: 'note', label: 'Next daily note', sub: 'The day after this one, or after today', keys: kb('next-day'), run: () => onCommand('next-day') },
    looseDaily().length && { ico: 'folder', label: `Move daily notes into ${state.dailyDir}`, sub: `${num(looseDaily().length)} outside it`, run: () => onCommand('daily-folder') },
    { ico: 'note', label: 'Home', sub: 'Today’s to-dos, recent notes and your writing streak', run: goHome },
    state.active && { ico: 'note', label: 'Note icon…', sub: 'An emoji before the title, shown in the list and tabs', run: () => iconPicker(innerWidth / 2 - 150, 90, state.active) },
    { ico: 'down', label: 'Open Archive', sub: `${num(store.live().filter(x => store.meta(x).archived).length)} notes`, run: go(() => { setScope('archive'); toggleSide(true); }) },
    n && { ico: 'down', label: store.meta(n).archived ? 'Unarchive this note' : 'Archive this note', sub: 'Hidden from the list, not deleted', run: () => archive([n.id], !store.meta(n).archived) },
    n && { ico: 'lock', label: store.meta(n).locked ? 'Unlock note' : 'Lock note', sub: 'Read-only: no edits, renames, moves or trashing until you unlock it', keys: kb('lock'), run: () => lockNote(n.id, !store.meta(n).locked) },
    n && { ico: 'theme', label: 'Color label…', sub: store.meta(n).label || 'None', keys: kb('label-note'), run: () => setTimeout(() => pickLabel([n.id])) },
    { ico: 'trash', label: 'Open Trash', sub: `${num(store.trashed().length)} notes`, run: go(() => { setScope('trash'); toggleSide(true); }) },
  ].filter(Boolean);
}

const hl = (text, term) => {
  const i = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  return i < 0 ? escapeHtml(text)
    : escapeHtml(text.slice(0, i)) + '<b>' + escapeHtml(text.slice(i, i + term.length)) + '</b>' + escapeHtml(text.slice(i + term.length));
};

const LEAD = /^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d{1,9}[.)]\s+)/;

function matchLines(body, words) {
  const out = [];
  body.split('\n').forEach((line, i) => {
    const low = search.fold(line);
    if (line.trim() && words.every(w => low.includes(w))) out.push({ i, text: line.replace(LEAD, '').trim() });
  });
  return out;
}

const hlAll = (text, words) => {
  const at = words.length ? search.fold(text).indexOf(words[0]) : -1;
  const cut = at > 60 ? '…' + text.slice(at - 40) : text;
  return search.mark(cut.length > 160 ? cut.slice(0, 160) + '…' : cut, words, 'b');
};

// Chips that cut a search down: the filters already in it (a tap takes one out), then what would split the results, each with how many notes it leaves.
function narrowHtml(raw, list) {
  const on = search.filtersIn(raw), more = search.facets(list, raw);
  return on.map(f => `<button type="button" class="on" data-drop="${escapeAttr(f.token)}" title="Remove this filter"><span>${escapeHtml(f.label)}</span>${ICON.x}</button>`).join('')
    + more.map(f => `<button type="button" data-more="${escapeAttr(f.token)}" title="Only these ${num(f.n)}">${f.kind === 'folder' && f.token !== 'is:unfiled' ? FOLDER : ''}<span>${escapeHtml(f.label)}</span><i>${num(f.n)}</i></button>`).join('');
}
const paintNarrow = (box, html) => { if (box._html !== html) { box._html = html; box.innerHTML = html; box.scrollLeft = 0; } box.hidden = !html; };
const narrowed = (e, raw) => {
  const { drop, more } = e.target.closest('button')?.dataset || {};
  return drop !== undefined ? search.dropFilter(raw, drop) : more !== undefined ? search.addFilter(raw, more) : null;
};

// Shows a place found by name. A folder is never a filter: the tree opens down to it.
function openPlace({ folder, tag }) {
  if (tag) return filterTag(tag);
  el.q.value = state.query = '';
  openDir(folder);
  toggleSide(true);
  requestAnimationFrame(() => treeRow('folder', folder)?.scrollIntoView({ block: 'center' }));
}

// Folders and tags whose own name starts with what was typed.
function findPlaces(plain) {
  const q = search.fold(plain);
  if (q.length < 2) return [];
  const starts = s => s.startsWith(q) || s.split(/[\s_-]+/).some(w => w.startsWith(q)), by = (a, b) => (search.fold(b[0]) === q) - (search.fold(a[0]) === q) || b[1] - a[1], count = n => `${num(n)} note${n === 1 ? '' : 's'}`;
  return [
    ...allFolders().filter(([f]) => f !== spaces.root() && starts(search.fold(leaf(f)))).sort(by).slice(0, 3).map(([f, n]) => ({ kind: 'go', ico: 'folder', label: spaces.rel(f).replaceAll('/', ' / '), sub: count(n), exact: search.fold(leaf(f)) === q, run: () => openPlace({ folder: f }) })),
    ...store.tagCounts().filter(([t]) => starts(search.fold(t.split('/').pop()))).sort(by).slice(0, 2).map(([t, n]) => ({ kind: 'go', ico: 'tag', label: '#' + t, sub: count(n), run: () => openPlace({ tag: t }) })),
  ];
}

function paintText(term, t0) {
  const words = search.lineWords(term);
  pItems = [];
  pIndex = 0;
  let html = '', notes = 0;
  const found = words.length ? search.search(term, store.notes, { limit: 1e6 }) : [];
  paintNarrow($('p-narrow'), words.length ? narrowHtml(term, found) : '');
  for (const n of found.slice(0, 200)) {
    if (isTemplate(n)) continue;
    const lines = matchLines(n.body, words);
    if (!lines.length) continue;
    notes++;
    html += `<div class="pal-grp pal-file">${escapeHtml(n.title)}<i>${lines.length}</i></div>`;
    for (const l of lines.slice(0, 5)) {
      html += `<div class="pal-row pal-line${pItems.length ? '' : ' on'}" data-i="${pItems.length}"><span class="pi ln">${l.i + 1}</span><span class="pt">${hlAll(l.text, words)}</span><span class="pk"><kbd class="enter">↵</kbd></span></div>`;
      pItems.push({ kind: 'note', note: n, line: l.i });
    }
    if (pItems.length >= 150) break;
  }
  el.pList.innerHTML = !words.length ? '<div class="pal-empty">Type to search the text of every note. <kbd>↵</kbd> opens it at that line.</div>'
    : html ? `<div class="pal-grp">${num(pItems.length)} line${pItems.length === 1 ? '' : 's'} in ${num(notes)} note${notes === 1 ? '' : 's'}</div>` + html
    : '<div class="pal-empty">No line in any note matches.</div>';
  el.pMs.textContent = '';
}

function paintPalette() {
  const t0 = performance.now();
  const q = el.pInput.value.trim();
  const scope = q.startsWith('>') ? 'cmds' : pScope;
  const term = q.replace(/^>/, '').trim();
  const plain = term.replace(/-?"[^"]*"?/g, ' ').split(/\s+/).filter(p => p && !/^(#|-.|[a-z]+:)/i.test(p)).join(' ');
  for (const b of el.pScope.querySelectorAll('[data-ps]')) b.classList.toggle('on', b.dataset.ps === scope);
  if (scope === 'cmds' || pickMode) paintNarrow($('p-narrow'), '');
  if (scope === 'text') { paintText(term, t0); return paintPeek(); }
  if (pickMode) { paintPick(q, t0); return paintPeek(); }

  const used = new Map(usedCmds.map((l, i) => [l, 10 - i]));
  const cmds = scope === 'notes' ? [] : commands()
    .filter(c => term || scope === 'cmds' || c.core || used.has(c.label))
    .map(c => ({ ...c, kind: 'cmd', used: used.has(c.label), score: term ? search.fuzzy(term, c.label) : 0 }))
    .filter(c => c.score >= 0)
    .map(c => ({ ...c, score: c.score + (used.get(c.label) || 0) * (term ? 6 : 1) }));
  cmds.sort((a, b) => b.score - a.score);
  const usedN = term ? 0 : cmds.filter(c => c.used).length;

  const rank = new Map(recent.filter(id => id !== state.active).map((id, i) => [id, 50 - i]));
  let notes = [], found = [];
  const fills = scope === 'cmds' ? [] : search.complete(el.pInput.value.trimStart(), { folders: allFolders(), tags: store.tagCounts() })
    .map(c => ({ kind: 'fill', ico: { folder: 'folder', tag: 'tag' }[c.kind] || 'find', label: c.label, sub: c.n === undefined ? '' : `${num(c.n)} note${c.n === 1 ? '' : 's'}`, query: c.query }));
  if (scope !== 'cmds' && !term) notes = store.live().filter(n => !isTemplate(n) && !store.meta(n).todo && spaces.has(n)).map(n => ({ kind: 'note', note: n, score: n.id === state.active ? 0 : (rank.get(n.id) || 0) * 1e9 + n.updated / 1e7 }));
  else if (scope !== 'cmds') {
    found = search.search(term, store.notes, { limit: 1e6 });
    const hits = new Map(found.slice(0, 300).map((n, i) => [n.id, 30 - i / 10]));
    const pool = term === plain ? store.live().filter(n => !isTemplate(n) && !store.meta(n).todo && spaces.has(n)) : [...hits.keys()].map(id => store.notes.get(id));
    notes = pool.map(n => {
      const f = plain ? search.fuzzy(plain, n.title, true) : -1, h = hits.get(n.id) || 0;
      return { kind: 'note', note: n, score: f < 0 && !h ? -1 : Math.max(f, 0) + (f >= 0 ? 40 : 0) + h + (n.pinned ? 20 : 0) + (rank.get(n.id) || 0) / 2 };
    });
  }
  notes = notes.filter(n => n.score >= 0).sort((a, b) => b.score - a.score).slice(0, scope === 'notes' ? 40 : term ? 8 : 5);
  if (scope !== 'cmds') {
    // While a filter is half typed the chips go by the search without it.
    const part = fills.length ? term.replace(/\S+$/, '').trim() : term, list = part === term ? found : search.search(part, store.notes, { limit: 1e6 });
    paintNarrow($('p-narrow'), term || scope === 'notes' ? narrowHtml(part, term ? list : store.live().filter(n => !isTemplate(n) && !store.meta(n).todo && !store.meta(n).archived && spaces.has(n))) : '');
  }
  const words = search.lineWords(term);
  if (words.length) for (const it of notes) {
    if (words.every(w => it.note.title.toLowerCase().includes(w))) continue;
    const l = matchLines(it.note.body, words)[0];
    if (l) Object.assign(it, { line: l.i, snip: hlAll(l.text, words) });
  }

  const cmdList = scope === 'all' && term ? cmds.slice(0, 6) : cmds;
  const bare = x => x.toLowerCase().replace(/[’'.]/g, '');
  const cmdFirst = scope === 'all' && !!term && !!cmdList[0] && bare(cmdList[0].label).startsWith(bare(term))
    && !notes.some(it => words.every(w => it.note.title.toLowerCase().includes(w)));
  const places = scope === 'cmds' || term !== plain || !plain ? [] : findPlaces(plain), title = notes.some(it => search.fold(it.note.title) === search.fold(plain));
  // Nothing has every word: offer to make the note, as Enter always did, and list what comes closest.
  const near = scope !== 'cmds' && !notes.length && !fills.length ? search.nearly(term, store.notes, { limit: 8 }).map(({ note, miss }) => {
    const has = words.filter(w => !miss.includes(w)), l = has.some(w => !search.fold(note.title).includes(w)) && matchLines(note.body, has)[0];
    return { kind: 'note', note, line: l ? l.i : null, snip: `<s>${escapeHtml(miss.join(' '))}</s>${l ? ' ' + hlAll(l.text, has) : ''}` };
  }) : [];
  const make = near.length && !cmdList.length ? [{ kind: 'go', ico: 'plus', label: `Create “${term}”`, sub: '', run: () => followLink(term) }] : [];
  const all = found.length > notes.length && notes.length ? [{ kind: 'go', ico: 'list', label: `Show all ${num(found.length)} ${isPhone() ? 'as a list' : 'in the sidebar'}`, sub: 'To select, move or tag several', run: () => showSearch(term) }] : [];
  const noteGroup = [term ? `Notes${found.length > 1 ? ` · ${num(found.length)}` : ''}` : 'Recent', [...notes, ...all]];
  const cmdGroups = [['Recently used', cmdList.slice(0, usedN)], [scope === 'all' && !term ? 'Commands<span class="khint"> · <kbd>Tab</kbd> for all</span>' : 'Commands', cmdList.slice(usedN)]];
  const placeGroup = ['Folders and tags', places];
  const groups = [['Filter by', fills], ['', make], ...places[0]?.exact && !title ? [placeGroup] : [], ...cmdFirst ? [...cmdGroups, noteGroup] : [noteGroup, ...places[0]?.exact && !title ? [] : [placeGroup], ...cmdGroups], ['Closest · no note has every word', near]].filter(([, l]) => l.length);
  pItems = groups.flatMap(([, l]) => l);
  pIndex = 0;
  const row = (it, i) => it.kind === 'note'
    ? `<div class="pal-row${i ? '' : ' on'}" data-i="${i}"><span class="pi">${ICON.note}</span><span class="pt">${hl(it.note.title, plain)}</span><span class="ps${it.snip ? ' snip' : ''}">${
        it.snip || escapeHtml([it.note.folder, it.note.tags[0] && '#' + it.note.tags[0], fmt(it.note.updated)].filter(Boolean).join(', '))}</span><span class="pk"><kbd class="enter">↵</kbd></span></div>`
    : `<div class="pal-row${i ? '' : ' on'}" data-i="${i}"><span class="pi">${ICON[it.ico]}</span><span class="pt">${hl(it.label, term)}</span><span class="ps">${
        escapeHtml(it.sub || '')}</span><span class="pk">${it.keys ? keys(it.keys) : '<kbd class="enter">↵</kbd>'}</span></div>`;

  const quick = scope === 'all' && !term ? `<div class="pal-quick">${QUICK.map(([ico, label], i) => `<button data-quick="${i}" title="${label}">${ICON[ico]}<span>${label}</span></button>`).join('')}</div>` : '';
  let at = 0;
  el.pList.innerHTML = quick + (pItems.length
    ? groups.map(([head, l]) => (head ? `<div class="pal-grp">${head}</div>` : '') + l.map(it => row(it, at++)).join('')).join('')
    : scope === 'cmds' ? '<div class="pal-empty">No command matches.</div>'
    : `<div class="pal-empty">Nothing found. Press <kbd>↵</kbd> to create “${escapeHtml(term)}”.</div>`);
  el.pMs.textContent = '';
  paintPeek();
}

let pickMode = null;

function openPicker(placeholder, list, make, at) {
  // Measured first: opening saves the note, which redraws the row of buttons this one is in.
  const r = at?.isConnected && !isMobile() ? at.getBoundingClientRect() : null;
  pickMode = { list, make };
  openPalette();
  el.pScope.hidden = true;
  $('p-newtab').hidden = true;
  $('p-enter').textContent = 'choose';
  el.pInput.placeholder = placeholder;
  if (!r) return;
  const pal = el.palette.querySelector('.pal'), w = 264;
  const left = Math.max(8, Math.min(r.left, innerWidth - w - 8)), below = r.bottom + 10 + 220 < innerHeight;
  el.palette.classList.add('pop');
  el.palette.classList.toggle('up', !below);
  Object.assign(pal.style, { left: left + 'px', top: below ? r.bottom + 10 + 'px' : '', bottom: below ? '' : innerHeight - r.top + 10 + 'px' });
  pal.style.setProperty('--ax', Math.round(Math.min(Math.max(r.left + Math.min(r.width / 2, 24) - left, 16), w - 16)) + 'px');
}

function paintPick(term, t0) {
  const low = term.toLowerCase();
  const list = pickMode.list.map(it => ({ ...it, kind: 'cmd', score: term ? search.fuzzy(term, it.label) : 0 })).filter(it => it.score >= 0).sort((a, b) => b.score - a.score);
  const { make } = pickMode;
  if (make && term && !pickMode.list.some(it => it.label.toLowerCase() === low)) list.push({ kind: 'cmd', ico: 'plus', label: make.label(term), run: () => make.run(term) });
  pItems = list;
  pIndex = 0;
  el.pList.innerHTML = list.length ? list.map((it, i) => `<div class="pal-row${i ? '' : ' on'}" data-i="${i}"><span class="pi">${it.dot ? `<i class="pick-dot" style="background:${it.dot}"></i>` : ICON[it.ico]}</span><span class="pt">${hl(it.label, term)}</span><span class="ps">${it.on ? CHECKM : escapeHtml(it.sub || '')}</span><span class="pk"><kbd class="enter">↵</kbd></span></div>`).join('')
    : '<div class="pal-empty">Nothing matches.</div>';
  el.pMs.textContent = '';
}

const targets = () => picked.size ? [...picked] : [cursor ?? state.active].filter(id => id && items.some(it => it.id === id));

function pickFolder(ids, at) {
  if (!ids.length) return;
  const one = ids.length === 1 && store.notes.get(ids[0]), near = one ? likely(one.id) : [];
  openPicker(ids.length > 1 ? `Move ${num(ids.length)} notes to…` : 'Move to folder…', [
    ...near.map(f => ({ ico: 'folder', label: f, sub: 'Suggested', run: () => moveToFolder(ids, f) })),
    ...allFolders().filter(([f]) => !near.includes(f)).map(([f]) => ({ ico: 'folder', label: f, sub: one && one.folder === f ? 'current' : '', run: () => moveToFolder(ids, f) })),
    ...!one || one.folder ? [{ ico: 'x', label: 'No folder', run: () => moveToFolder(ids, '') }] : [],
  ], { label: t => `New folder “${t}”`, run: t => moveToFolder(ids, t) }, at);
}

function pickLabel(ids) {
  if (!ids.length) return;
  const cur = ids.length === 1 ? store.meta(store.notes.get(ids[0])).label : null;
  openPicker('Color label…', [
    ...Object.entries(store.LABELS).map(([k, c]) => ({ dot: c, label: k[0].toUpperCase() + k.slice(1), sub: k === cur ? 'current' : '', run: () => setLabel(ids, k) })),
    { ico: 'x', label: 'No color', run: () => setLabel(ids, null) },
  ]);
}

function addTag(ids, tag) {
  tag = tag.replace(/^#+/, '').replace(/[^\p{L}\p{N}_/-]+/gu, '-').replace(/^-+|-+$/g, '');
  if (!tag) return;
  if (ids.includes(loaded) || ids.includes(split?.id)) commit();
  const done = [];
  let locked = 0;
  for (const id of ids) {
    const note = store.notes.get(id);
    if (!note || note.tags.some(t => t.toLowerCase() === tag.toLowerCase())) continue;
    if (isLocked(id)) { locked++; continue; }
    const body = note.body.replace(/\s+$/, ''), last = body.split('\n').pop();
    store.update(id, { body: /^(#[\p{L}\p{N}][\p{L}\p{N}_/-]*\s*)+$/u.test(last) ? `${body} #${tag}` : `${body}\n\n#${tag}` });
    done.push(id);
  }
  if (ids.includes(loaded) || ids.includes(split?.id)) reload();
  refreshList();
  const skip = locked ? ` · ${num(locked)} locked note${locked === 1 ? '' : 's'} left as they were` : '';
  // The chip appearing under the title is the answer; a message about it too would only cover the page.
  if (!locked && done.length === 1 && done[0] === loaded && state.mode === 'live') return;
  toast(done.length ? `Tagged ${done.length > 1 ? num(done.length) + ' notes' : '“' + store.notes.get(done[0]).title + '”'} #${tag}${skip}` : locked ? `Locked, so not tagged #${tag}` : `Already tagged #${tag}`);
}

function dropTag(ids, tag) {
  ids = lockedOut(ids);
  if (ids.includes(loaded) || ids.includes(split?.id)) commit();
  const done = ids.map(id => store.untag(id, tag)).filter(Boolean);
  if (!done.length) return ids.length && toast(`#${tag} is only in a link here, so it stays`);
  done.forEach(d => reloadNote(d.id));
  refreshList();
  toast(`Removed #${tag}${done.length > 1 ? ` from ${num(done.length)} notes` : ''}`, 6000, { label: 'Undo', run: () => {
    commit();
    for (const d of done) { const n = store.notes.get(d.id); if (n && !n.deleted && n.body === d.body) store.update(d.id, { body: d.was }); }
    done.forEach(d => reloadNote(d.id));
    refreshList();
  } });
}

function tagMenu(x, y, tag, id) {
  openMenu(x, y, [
    ['Show notes', 'list', () => filterTag(tag)],
    ['Rename tag…', 'pencil', () => renameTag(tag)],
    id && !isLocked(id) && null,
    id && !isLocked(id) && ['Remove from this note', 'x', () => dropTag([id], tag)],
  ]);
}

async function renameTag(tag) {
  const to = (await modal({ title: `Rename #${tag}`, note: 'Every note that uses it is updated, nested tags too. Code, links and locked notes are left as they are.', value: tag, ok: 'Rename' }))?.trim().replace(/^#+/, '');
  if (!to || to === tag) return;
  if (!store.TAG_OK.test(to)) return toast('A tag needs at least one letter and no spaces');
  const swap = (a, b) => { for (const t of [...state.tags]) if (t === a || t.startsWith(a + '/')) { state.tags.delete(t); state.tags.add(b + t.slice(a.length)); } };
  commit();
  const n = store.live().filter(x => x.tags.some(t => t === tag || t.startsWith(tag + '/'))).length;
  if (n > 20) await bulkSnapshot(`Before renaming #${tag} in ${num(n)} notes`);
  const done = store.retag(tag, to);
  if (!done.length) return toast(`Nothing to rename: #${tag} is only in code, links or locked notes`);
  swap(tag, to);
  done.forEach(d => reloadNote(d.id));
  refreshList();
  toast(`Renamed #${tag} to #${to} in ${done.length === 1 ? '1 note' : num(done.length) + ' notes'}`, 6000, { label: 'Undo', run: () => {
    commit();
    let kept = 0;
    for (const d of done) { const x = store.notes.get(d.id); if (x && !x.deleted && x.body === d.body) store.update(d.id, { body: d.was }); else kept++; }
    swap(to, tag);
    done.forEach(d => reloadNote(d.id));
    refreshList();
    toast(kept ? `Undone, except ${num(kept)} note${kept === 1 ? '' : 's'} changed since` : 'Rename undone');
  } });
}

function pickTag(ids, at) {
  if (!ids.length) return;
  const has = t => ids.every(id => store.notes.get(id)?.tags.includes(t));
  const all = store.tagCounts().map(([t, c]) => ({ dot: `oklch(.62 .14 ${hue(t)})`, label: t, sub: String(c), on: has(t), run: () => has(t) ? dropTag(ids, t) : addTag(ids, t) }));
  openPicker('Find or create a tag…', all.sort((a, b) => b.on - a.on), { label: t => `New tag #${t.replace(/^#+/, '')}`, run: t => addTag(ids, t) }, at);
}

function listKey(e) {
  const k = e.key, ids = targets();
  if (k === 'j' || k === 'k' || k === 'J' || k === 'K') return moveCursor(k.toLowerCase() === 'j' ? 1 : -1, e.shiftKey), true;
  if (!ids.length) return false;
  const one = ids.length === 1 ? ids[0] : null;
  if (k === 'e' && one) renameNote(one);
  else if (k === 'p') { const pin = ids.some(id => !store.notes.get(id)?.pinned); ids.forEach(id => store.update(id, { pinned: pin }, { silent: true, keep: true })); refreshList(); if (ids.includes(state.active)) loadActive(); toast(pin ? 'Pinned' : 'Unpinned'); }
  else if (k === 'a') { const on = state.scope !== 'archive'; picked.clear(); paintSel(); archive(ids, on); }
  else if (k === 'x') { picked.clear(); paintSel(); onCommand(state.scope === 'trash' ? 'purge-many' : 'delete-many', ids); }
  else if (k === 'm') pickFolder(ids);
  else if (k === 'l') pickLabel(ids);
  else if (k === 't') pickTag(ids);
  else if (k === 'v' && one && !isPhone()) openSplit(one);
  else return false;
  return true;
}

function movePalette(delta) {
  if (!pItems.length) return;
  pIndex = (pIndex + delta + pItems.length) % pItems.length;
  const list = el.pList.querySelectorAll('.pal-row');
  list.forEach((c, i) => c.classList.toggle('on', i === pIndex));
  list[pIndex]?.scrollIntoView({ block: 'nearest' });
  paintPeek();
}

function paintPeek() {
  const it = pItems[pIndex], n = it?.note, box = $('p-prev');
  // One size for the whole palette: commands get a card in the same pane notes get a preview in.
  const show = !isMobile() && !pickMode && !!it;
  box.hidden = !show;
  box.parentNode.parentNode.classList.toggle('wide', show || (!isMobile() && !pickMode));
  if (!show) return;
  if (!n) {
    box.innerHTML = `<div class="pp-cmd"><span class="pp-ci">${ICON[it.ico] || ''}</span><h3 class="pp-t">${escapeHtml(it.label)}</h3>${it.sub ? `<p class="pp-sub">${escapeHtml(it.sub)}</p>` : ''}${it.keys ? `<div class="pp-keys">${keys(it.keys)}</div>` : ''}</div>`;
    return;
  }
  const body = n.body.split('\n').slice(1).join('\n').slice(0, 1500);
  box.innerHTML = `<div class="pp-h">${ICON.folder}<span>${escapeHtml(n.folder ? n.folder.replaceAll('/', ' / ') : 'No folder')}</span><span class="pp-ed">Edited ${escapeHtml(edited(n.updated))}</span></div><h3 class="pp-t">${escapeHtml(n.title)}</h3>${n.tags.length ? `<div class="pp-tags">${n.tags.slice(0, 4).map(t => `<span class="chip" style="--h:${hue(t)}">${escapeHtml(t)}</span>`).join('')}</div>` : ''}<div class="pp-md">${body.trim() ? render(body) : '<p class="pp-none">Empty note</p>'}</div>`;
}

function setPalQuery(q) {
  el.pInput.value = q;
  paintPalette();
  el.pInput.focus();
  el.pInput.setSelectionRange(q.length, q.length);
}

// A search as the sidebar's list, where notes can be picked together.
function showSearch(q) {
  if (state.scope !== 'all') setScope('all');
  el.q.value = state.query = q;
  el.list.scrollTop = 0;
  refreshList();
  toggleSide(true);
}

function runPalette(newTab = false) {
  const it = pItems[pIndex];
  if (it?.kind === 'fill') return setPalQuery(it.query);
  const q = el.pInput.value.trim(), title = q.replace(/^>/, '').trim(), pick = pickMode;
  if (!it && !pick && (q.startsWith('>') || !['all', 'notes'].includes(pScope))) return;
  closePalette();
  if (pick) return it?.run?.();
  if (!it) return title && followLink(title);
  if (it.kind === 'cmd') {
    usedCmds = [it.label, ...usedCmds.filter(l => l !== it.label)].slice(0, 4);
    try { localStorage.setItem('npplus.used-cmds', JSON.stringify(usedCmds)); } catch {}
  }
  if (it.kind !== 'note') {
    const from = palFrom, n = layers.length;
    palFrom = null;
    it.run();
    return setTimeout(() => from?.a.isConnected && !el.palette.contains(from.a) && el.palette.hidden && layers.length <= n && [document.body, el.pInput].includes(document.activeElement) && !document.querySelector('.lockscreen:not([hidden]), .overlay:not([hidden])') && from.a.focus({ preventScroll: true }), 60);
  }
  openNote(it.note.id, { focus: true, replace: !newTab });
  if (it.line != null) requestAnimationFrame(() => goLine(it.line));
}

function goLine(line) {
  markJump();
  if (state.mode === 'live') return live.gotoLine(line);
  const pos = el.editor.value.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0);
  el.editor.focus();
  el.editor.setSelectionRange(pos, pos);
}

function focusSearch() {
  if (!isMobile() && !el.q.value) return openPalette();
  toggleSide(true);
  el.q.focus();
  el.q.select();
}

function wrap(before, after = before) {
  if (el.editor.readOnly) return;
  const t = el.editor;
  const [s, e] = [t.selectionStart, t.selectionEnd];
  const sel = t.value.slice(s, e);
  t.setRangeText(before + sel + after, s, e, 'select');
  if (s === e) t.setSelectionRange(s + before.length, s + before.length);
  onInput();
}

const WRAPS = { '*': '*', _: '_', '`': '`', '~': '~', '=': '=', '(': ')', '[': ']', '"': '"' };

let srcPlainAt = 0;

function editorKeys(e) {
  if (el.editor.readOnly) return;
  const t = el.editor, { selectionStart: s, selectionEnd: en, value: v } = t, mod = e.ctrlKey || e.metaKey;
  if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') srcPlainAt = Date.now();
  if (s !== en && WRAPS[e.key] && !mod && !e.altKey) {
    e.preventDefault();
    t.setRangeText(e.key + v.slice(s, en) + WRAPS[e.key], s, en);
    t.setSelectionRange(s + 1, en + 1);
    return onInput();
  }
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a' && /^# /.test(v)) {
    const nl = (v + '\n').indexOf('\n'), body = Math.min(v.length, nl + 1 + /^\n*/.exec(v.slice(nl + 1))[0].length), [x, y] = en <= nl ? [2, nl] : [body, v.length];
    if (s !== x || en !== y) { e.preventDefault(); return t.setSelectionRange(x, y); }
  }
  const a = v.lastIndexOf('\n', s - 1) + 1, bi = v.indexOf('\n', en > s && v[en - 1] === '\n' ? en - 1 : en), b = bi < 0 ? v.length : bi;
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l') {
    e.preventDefault();
    if (!(s === a && s !== en && (en === b || en === b + 1))) return t.setSelectionRange(a, Math.min(b + 1, v.length));
    const ni = v.indexOf('\n', en);
    return t.setSelectionRange(a, ni < 0 ? v.length : ni + 1);
  }
  if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    const block = v.slice(a, b);
    if (e.key === 'ArrowUp') {
      if (!a) return;
      const p = v.lastIndexOf('\n', a - 2) + 1;
      t.setRangeText(block + '\n' + v.slice(p, a - 1), p, b);
      t.setSelectionRange(s - (a - p), en - (a - p));
    } else {
      if (b >= v.length) return;
      const ni = v.indexOf('\n', b + 1), n = ni < 0 ? v.length : ni;
      t.setRangeText(v.slice(b + 1, n) + '\n' + block, a, n);
      t.setSelectionRange(s + n - b, en + n - b);
    }
    return onInput();
  }
  if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'd') {
    e.preventDefault();
    const dup = s === en ? '\n' + v.slice(a, b) : v.slice(s, en);
    t.setRangeText(dup, s === en ? b : en, s === en ? b : en);
    t.setSelectionRange(s === en ? s + dup.length : en, s === en ? s + dup.length : en + dup.length);
    return onInput();
  }
  if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const [s, e2] = [t.selectionStart, t.selectionEnd];
    if (s === e2 && !e.shiftKey) { t.setRangeText('  ', s, s, 'end'); onInput(); return; }
    const start = t.value.lastIndexOf('\n', s - 1) + 1;
    const block = t.value.slice(start, e2);
    const out = e.shiftKey
      ? block.replace(/^ {1,2}/gm, '')
      : block.replace(/^/gm, '  ');
    t.setRangeText(out, start, e2, 'select');
    onInput();
    return;
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    const s = t.selectionStart;
    const line = t.value.slice(t.value.lastIndexOf('\n', s - 1) + 1, s);
    const m = /^(\s*)([-*+]|\d{1,9}[.)])\s+(\[[ xX]\]\s+)?/.exec(line);
    if (m && line.trim() !== m[0].trim()) {
      e.preventDefault();
      const bullet = /\d/.test(m[2]) ? (parseInt(m[2]) + 1) + m[2].slice(-1) : m[2];
      t.setRangeText('\n' + m[1] + bullet + ' ' + (m[3] ? '[ ] ' : ''), s, t.selectionEnd, 'end');
      onInput();
    } else if (m) {
      e.preventDefault();
      const start = t.value.lastIndexOf('\n', s - 1) + 1;
      t.setRangeText('\n', start, s, 'end');
      onInput();
    }
    return;
  }
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); wrap('**'); }
  else if (mod && !e.shiftKey && e.key.toLowerCase() === 'i') { e.preventDefault(); wrap('*'); }
  else if (mod && e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); wrap('[[', ']]'); }
  else if (mod && !e.shiftKey && e.key === '`') { e.preventDefault(); wrap('`'); }
}

function bindViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement.style;
  const fit = () => {
    if (Math.abs(vv.scale - 1) > 0.01) return;
    root.setProperty('--vv-top', vv.offsetTop + 'px');
    root.setProperty('--vv-h', vv.height + 'px');
    root.setProperty('--vv-gap', Math.max(0, innerHeight - vv.offsetTop - vv.height) + 'px');
    const was = el.app.classList.contains('kb');
    if (el.app.classList.toggle('kb', innerHeight - vv.height > 120) && !was) typewriter();
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  fit();
}

function unhover(rules = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } })) {
  for (const r of rules) {
    if (r.cssRules?.length) unhover([...r.cssRules]);
    if (r.selectorText?.includes(':hover') && !/opacity|display|visibility/.test(r.style.cssText)) r.selectorText = r.selectorText.replaceAll(':hover', ':not(*)');
  }
}

function macLabels() {
  const skip = '#live, #live2, #editor, #list, textarea, input, [contenteditable]';
  for (const e of document.querySelectorAll('[title]')) if (!e.closest(skip)) e.title = keyText(e.title);
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: t => /\b(Ctrl|Alt|Shift)\b/.test(t.data) && !t.parentElement.closest(skip) ? 1 : 3 });
  for (let t; (t = w.nextNode());) t.data = keyText(t.data);
}

export function bind() {
  bindViewport();
  if (MAC) macLabels();
  if (matchMedia('(hover: none)').matches) unhover();
  bindTodos();
  if (!SOLO) reminders.start(remindersApi);
  bindCapture();
  bindLightbox();
  bindCalendar();
  bindKeySheet();
  el.list.addEventListener('scroll', paintRows, { passive: true });
  addEventListener('resize', () => { paintRows(); grow(); scheduleGutter(); posSoon(); }, { passive: true });

  el.list.addEventListener('click', e => {
    const grp = e.target.closest('.grp');
    if (grp) return toggleGroup(grp.dataset.g);
    const row = e.target.closest('.row');
    if (row) clickRow(e, row.dataset.id);
  });
  el.list.addEventListener('mousedown', e => e.shiftKey && e.target.closest('.row') && e.preventDefault());
  for (const box of [el.list, $('nav')]) box.addEventListener('auxclick', e => {
    const id = e.target.closest('.row')?.dataset.id ?? e.target.closest('.nt')?.dataset.note;
    if (!id || e.button !== 1) return;
    e.preventDefault();
    if (state.tabs.includes(id)) return;
    state.tabs.push(id);
    paintTabs();
    saveUI();
    toast('Opened in a new tab');
  });
  addEventListener('mousedown', e => {
    if (e.button === 1 && !e.target.closest('a[href], textarea, input, [contenteditable="true"]')) e.preventDefault();
  }, true);

  $('q-save').onclick = e => { e.preventDefault(); toggleSaved(el.q.value.trim()); };
  $('fchips').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const { view, q = '', place = 'all' } = b.dataset;
    if (view) setPhoneView(view);
    el.q.value = state.query = q;
    setScope(place);
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  $('props').onclick = e => {
    const b = e.target.closest('button'), n = store.notes.get(loaded);
    if (!b || !n) return;
    if (b.dataset.untag) return dropTag([n.id], b.dataset.untag);
    if (b.dataset.tag) return filterTag(b.dataset.tag);
    if (b.dataset.p === 'folder') pickFolder([n.id], b);
    else if (b.dataset.p === 'tag') pickTag([n.id], b);
    else goLine(+b.dataset.line);
  };
  $('props').oncontextmenu = e => {
    const b = e.target.closest('.ptag')?.querySelector('[data-tag]');
    if (b && loaded) { e.preventDefault(); tagMenu(e.clientX, e.clientY, b.dataset.tag, loaded); }
  };
  const propsRO = new ResizeObserver(placeProps);
  propsRO.observe(el.live);
  propsRO.observe(el.live.parentNode);
  $('q-clear').onclick = e => { e.preventDefault(); el.q.value = state.query = ''; refreshList(); if (isMobile()) el.q.focus(); };
  el.q.addEventListener('focus', () => { if (isMobile() || el.q.value) return; el.q.blur(); openPalette(); });
  el.q.addEventListener('input', () => {
    state.query = el.q.value;
    el.list.scrollTop = 0;
    refreshList();
  });
  el.q.addEventListener('keydown', e => {
    if (e.key === 'Escape' && el.q.value) { e.preventDefault(); el.q.value = ''; state.query = ''; refreshList(); el.q.blur(); }
    else if (e.key === 'Escape') el.q.blur();
    if (e.key === 'Enter' && rows[0]) openNote(rows[0].id, { focus: true });
    if (e.key === 'ArrowDown' && treeHome()) { e.preventDefault(); return $('nav-folders').firstElementChild?.focus(); }
    if (e.key === 'ArrowDown' && rows[0]) { e.preventDefault(); el.list.focus(); moveCursor(1, false, true); }
  });

  el.tabs.addEventListener('click', e => {
    const x = e.target.closest('[data-close]');
    if (x) return closeTab(x.dataset.close);
    if (e.target.closest('[data-new]')) return onCommand('new');
    const tab = e.target.closest('.tab');
    if (tab) openNote(tab.dataset.id, { focus: true });
  });
  el.tabs.addEventListener('scroll', fadeTabs, { passive: true });
  // The note toolbar joins the title bar after the tabs paint, so keep the open tab in view when the strip changes width.
  new ResizeObserver(() => { const on = el.tabs.querySelector('.tab.on'); on?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (on && on === el.tabs.lastElementChild) el.tabs.scrollLeft = el.tabs.scrollWidth; fadeTabs(); }).observe(el.tabs);
  if (!DESKTOP) el.tabs.addEventListener('dblclick', e => e.target === el.tabs && onCommand('new'));
  el.tabs.addEventListener('pointerdown', e => {
    const tab = e.target.closest('.tab');
    if (!tab || e.button || e.pointerType !== 'mouse' || e.target.closest('[data-close]')) return;
    const x0 = e.clientX, pin = tab.classList.contains('pinned');
    let moved = false;
    const move = ev => {
      if (!moved && Math.abs(ev.clientX - x0) < 6) return;
      moved = true;
      tab.classList.add('dragging');
      const peers = [...el.tabs.querySelectorAll('.tab')].filter(t => t !== tab && t.classList.contains('pinned') === pin);
      const next = peers.find(t => { const r = t.getBoundingClientRect(); return ev.clientX < r.left + r.width / 2; });
      next ? next.before(tab) : peers.at(-1)?.after(tab);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      tab.classList.remove('dragging');
      if (!moved) return;
      state.tabs = [...el.tabs.querySelectorAll('.tab')].map(t => t.dataset.id);
      saveUI();
      paintTabs();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  });
  const tabWheel = e => {
    const t = el.tabs, d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!d || t.scrollWidth <= t.clientWidth) return;
    e.preventDefault();
    t.scrollLeft += d * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? t.clientWidth : 1);
  };
  for (const n of [el.tabs, $('home-tab'), $('tabs-end')]) n.addEventListener('wheel', tabWheel, { passive: false });
  $('tabs-end').onclick = e => e.target.closest('[data-new]') ? onCommand('new') : e.target.closest('[data-list]') && openTabList();
  $('trash-empty').onclick = () => onCommand('empty-trash');
  $('graph-btn').onclick = openGraph;
  $('due-btn').onclick = openTodos;
  $('cal-btn').onclick = openCalendar;
  $('split-close').onclick = closeSplit;
  $('split-flip').onclick = flipSplit;
  el.tabs.addEventListener('auxclick', e => {
    const tab = e.target.closest('.tab');
    if (tab && e.button === 1) { e.preventDefault(); closeTab(tab.dataset.id); }
  });

  el.stMode.onclick = () => setMode(state.mode === 'live' ? 'source' : 'live');
  el.modes.addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (b) setMode(b.dataset.mode);
  });

  el.editor.addEventListener('input', () => onInput());
  el.editor.addEventListener('keydown', editorKeys);
  for (const t of [el.editor, el.live]) for (const ev of ['input', 'keyup']) t.addEventListener(ev, typewriter);
  for (const p of [el.panes, el.panes2]) p.addEventListener('mousedown', e => {
    if (e.target !== p || e.button || state.reading) return;
    const doc = p.querySelector(state.mode === 'source' ? '#editor' : '.doc.live');
    if (!doc || state.mode !== 'source' && !doc.isContentEditable) return;
    e.preventDefault();
    if (state.mode === 'source') return doc.focus();
    const r = doc.getBoundingClientRect(), last = (state.mode === 'source' ? doc.lastElementChild : live.tail(doc))?.getBoundingClientRect();
    if (!last || e.clientY > last.bottom) return live.focus(true, doc);
    const x = Math.min(Math.max(e.clientX, r.left + 40), r.right - 40), at = document.caretPositionFromPoint?.(x, e.clientY) ?? (q => q && { offsetNode: q.startContainer, offset: q.startOffset })(document.caretRangeFromPoint?.(x, e.clientY));
    if (!at || !doc.contains(at.offsetNode)) return live.focus(true, doc);
    doc.focus({ preventScroll: true });
    getSelection().collapse(at.offsetNode, at.offset);
  });
  let ptrAt = 0;
  el.live.addEventListener('pointerdown', () => (ptrAt = Date.now()), true);
  el.live.addEventListener('focusin', () => {
    const line = spotLine;
    spotLine = -1;
    if (line > 0 && Date.now() - ptrAt > 600 && state.mode === 'live') queueMicrotask(() => live.placeLine(line));
  });
  el.editor.addEventListener('paste', e => {
    if (el.editor.readOnly) return e.preventDefault();
    if (Date.now() - srcPlainAt < 1500) return void (srcPlainAt = 0);
    const plain = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'), url = plain.trim(), { selectionStart: s, selectionEnd: t, value } = el.editor, sel = value.slice(s, t);
    const text = s !== t && live.URL_RE.test(url) && !/\n/.test(sel) && !live.URL_RE.test(sel.trim()) ? `[${sel.replace(/[[\]\\]/g, '\\$&')}](${url})`
      : (value.slice(0, s).match(/^```/gm) || []).length % 2 ? plain : live.smart(e.clipboardData.getData('text/html'), plain);
    if (text === plain) return;
    e.preventDefault();
    el.editor.setRangeText(text, s, t, 'end');
    onInput();
  });
  el.editor.addEventListener('blur', commit);

  el.etools.addEventListener('mousedown', e => e.preventDefault());
  el.etools.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (['indent', 'outdent', 'up', 'down'].includes(a)) return state.mode === 'live' && live.nudge(a);
    if (a === 'style') return styleMenu();
    if (a === 'done') return hideBubble(), document.activeElement?.blur();
    if (a === 'add' || a === 'block') {
      if (state.mode !== 'live' || !loaded) return;
      if (isLocked(loaded)) return toast('This note is locked');
      if (a === 'add') return live.addBlock();
      const d = live.caretBlock();
      return d ? blockMenu(d, ...menuAt()) : toast('Tap a line first');
    }
    a === 'undo' ? undoRedo(-1) : a === 'redo' ? undoRedo(1) : a === 'export' ? onCommand('export-note') : a === 'media' ? onCommand('media') : insertKind(a);
  });

  history.setVersionHook(id => id === loaded && paintRailVersions(store.notes.get(id), true));
  el.rail.addEventListener('click', e => {
    const v = e.target.closest('[data-v]');
    if (v) {
      if (isPhone() && state.rail) toggleRail(false);
      return openHistory(loaded, +v.dataset.v || null);
    }
    const um = e.target.closest('[data-mention]');
    if (um) return linkMention(um.dataset.mention);
    const uf = e.target.closest('[data-unfile]');
    if (uf) return unfile(uf.dataset.unfile);
    const b = e.target.closest('[data-line], [data-link], [data-id], [data-tag]');
    if (!b) return;
    if (b.dataset.line !== undefined) {
      markJump();
      if (state.mode === 'live') live.gotoLine(+b.dataset.line);
      else {
        const pos = el.editor.value.split('\n').slice(0, +b.dataset.line).join('\n').length + 1;
        el.editor.focus();
        el.editor.setSelectionRange(pos, pos);
      }
    } else if (b.dataset.link) followLink(b.dataset.link);
    else if (b.dataset.id) openNote(b.dataset.id);
    else if (b.dataset.tag) filterTag(b.dataset.tag);
    if (isPhone() && state.rail) toggleRail(false);
  });
  $('rail-close').onclick = () => { toggleRail(false); guardTap(); };

  addEventListener('scroll', ({ target: t }) => {
    if (!(t instanceof Element)) return;
    t.classList.add('scrolling');
    clearTimeout(t.scrollEnd);
    t.scrollEnd = setTimeout(() => t.classList.remove('scrolling'), 900);
  }, { capture: true, passive: true });
  let sbOn = [];
  const sbMark = now => {
    for (const n of sbOn) now.includes(n) || n.classList.remove('sb-on');
    for (const n of now) n.classList.add('sb-on');
    sbOn = now;
  };
  addEventListener('pointerover', ({ target, pointerType }) => {
    if (pointerType !== 'mouse') return;
    const now = [];
    for (let n = target; n instanceof Element; n = n.parentElement) if (n.scrollHeight > n.clientHeight || n.scrollWidth > n.clientWidth) now.push(n);
    sbMark(now);
  }, { passive: true });
  document.addEventListener('pointerout', e => e.relatedTarget || sbMark([]), { passive: true });
  let scrollFrame = 0;
  el.panes.addEventListener('scroll', () => scrollFrame || (scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    if (el.app.classList.contains('focus')) tickFocus();
    paintReadbar(true);
    markMini();
  })), { passive: true });
  $('minitoc').addEventListener('click', e => {
    const a = e.target.closest('[data-line]');
    if (!a) return;
    markJump();
    if (state.mode === 'live') live.gotoLine(+a.dataset.line);
    else goLine(+a.dataset.line);
  });
  addEventListener('resize', () => paintReadbar());
  let outlineFrame = 0;
  document.addEventListener('selectionchange', () => {
    cancelAnimationFrame(outlineFrame);
    outlineFrame = requestAnimationFrame(() => { markOutline(); paintPos(); });
  });

  el.railBtn.onclick = () => toggleRail();
  el.sideBtn.onclick = () => toggleSide();
  $('find-btn').onclick = () => openPalette();
  $('ws-on').onclick = () => setSpaces(!spaces.enabled());
  $('ws-new').onclick = newSpace;
  paintSpace();
  $('m-back').onclick = () => toggleSide(true);
  const resizer = (grip, key, min, max, def, prop, left, dir = 1) => {
    const setW = w => { state[key] = w && Math.round(Math.min(max, Math.max(min, w))); state[key] ? el.app.style.setProperty(prop, state[key] + 'px') : el.app.style.removeProperty(prop); };
    grip.onpointerdown = e => {
      if (e.button) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      el.app.classList.add('resizing');
      const x0 = left();
      grip.onpointermove = m => setW(dir * (m.clientX - x0));
      grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; el.app.classList.remove('resizing'); saveUI(); paintRows(); };
    };
    grip.ondblclick = () => { setW(def); saveUI(); paintRows(); };
  };
  resizer($('side-grip'), 'sideW', 230, 440, 300, '--side-size', () => $('sidebar').getBoundingClientRect().left);
  resizer($('rail-grip'), 'railW', 200, 480, 0, '--rail-size', () => $('rail').getBoundingClientRect().right, -1);
  el.pin.onclick = () => onCommand('pin');
  $('lock-btn').onclick = toggleLock;
  el.live.addEventListener('pointerdown', e => { if (loaded && isLocked(loaded) && !store.notes.get(loaded)?.deleted && !e.target.closest('a, img, video, .co, .fn, input')) lockHint(); });
  el.more.onclick = $('m-more').onclick = e => {
    const r = e.currentTarget.getBoundingClientRect();
    if (state.active) openCtx(r.left, r.bottom + 6, state.active, 'more');
  };
  $('m-more').addEventListener('mousedown', e => e.preventDefault());
  const typing = () => {
    const was = el.app.classList.contains('editing');
    if (el.app.classList.toggle('editing', !!document.activeElement?.closest('#live, #live2, #editor, .ac')) && !was) typewriter();
  };
  addEventListener('focusin', typing);
  addEventListener('focusout', () => setTimeout(typing));
  document.addEventListener('selectionchange', typing);
  addEventListener('beforeinput', e => e.target.closest?.('#live, #live2, #editor') && !el.app.classList.contains('typing') && el.app.classList.add('typing'), true);
  addEventListener('pointermove', () => el.app.classList.contains('typing') && el.app.classList.remove('typing'), { passive: true });
  $('side-new').onclick = () => onCommand('new');
  $('nv-ws').onclick = e => { e.stopPropagation(); spaceMenu(); };
  const mark = document.querySelector('.capbar .mark');
  mark.onclick = goHome;
  mark.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome(); } };
  $('home-tab').onclick = goHome;
  $('home-tab').oncontextmenu = e => {
    e.preventDefault();
    openMenu(e.clientX, e.clientY, [['Hide Home tab', 'x', () => { state.homeTab = false; applyPrefs(); saveUI(); paintSettings(); toast('Home is back in the sidebar. Settings › Window › Home tab brings the tab back.', 5000); }]]);
  };
  el.blank.addEventListener('click', e => {
    const b = e.target.closest('[data-h], [data-id], [data-due-open], [data-dest]');
    if (!b) return;
    if (b.dataset.dest) {
      homeTo = b.dataset.dest;
      try { localStorage.setItem(HOME_KEY, homeTo); } catch {}
      paintDest();
      return $('hm-in').focus();
    }
    if (b.dataset.dueOpen) return openTaskLine(b.dataset.dueOpen, +b.dataset.dl);
    if (b.dataset.id) return openNote(b.dataset.id);
    ({ tasks: openTodos, new: () => onCommand('new'), today: () => onCommand('today'), all: () => { if (isPhone()) setPhoneView('recent'); setScope('all'); isMobile() ? toggleSide(true) : leaveHome(); } })[b.dataset.h]?.();
  });
  el.blank.addEventListener('change', e => e.target.matches('[data-due]') && toggleTodo(e.target.dataset.due, +e.target.dataset.dl, e.target.checked, alsoOf(e.target)));
  el.blank.addEventListener('submit', e => { e.preventDefault(); sendHome(); });
  el.blank.addEventListener('input', e => e.target.id === 'hm-in' && paintDest());
  NARROW.addEventListener('change', () => paintHome());
  $('st-tasks').onclick = () => openTodos();
  $('st-conf').onclick = () => { toggleSide(true); el.q.value = state.query = 'is:conflict'; refreshList(); };
  $('side-tpl').onclick = () => onCommand('from-template');
  $('settings-btn').onclick = $('cap-settings').onclick = () => openSettings();
  el.syncBtn.onclick = () => onCommand('settings');

  el.palette.querySelector('.dim').onclick = dismissPalette;
  el.pInput.addEventListener('input', () => { if (/\n/.test(el.pInput.value)) el.pInput.value = el.pInput.value.replace(/\s*\n\s*/g, ' '); paintPalette(); });
  el.pInput.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); movePalette(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); movePalette(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); runPalette(e.ctrlKey || e.metaKey); }
    else if (e.key === 'Escape') { e.preventDefault(); dismissPalette(); }
    else if (e.key === 'Tab' && !pickMode) { e.preventDefault(); if (el.pInput.value.startsWith('>')) el.pInput.value = el.pInput.value.slice(1).trimStart(); setPalScope(SCOPES[(SCOPES.indexOf(pScope) + (e.shiftKey ? SCOPES.length - 1 : 1)) % SCOPES.length]); }
  });
  el.pScope.addEventListener('click', e => {
    const b = e.target.closest('[data-ps]');
    if (!b) return;
    if (el.pInput.value.startsWith('>')) el.pInput.value = el.pInput.value.slice(1).trimStart();
    setPalScope(b.dataset.ps);
    el.pInput.focus();
  });
  el.pList.addEventListener('click', e => {
    const q = e.target.closest('[data-quick]');
    if (q) { closePalette(); return QUICK[+q.dataset.quick][2](); }
    const row = e.target.closest('[data-i]');
    if (row) { pIndex = +row.dataset.i; runPalette(e.ctrlKey || e.metaKey); }
  });
  // Held focus keeps a phone's keyboard up while chips are tapped.
  $('p-narrow').onmousedown = e => e.preventDefault();
  $('p-narrow').onclick = e => { const q = narrowed(e, el.pInput.value); if (q !== null) setPalQuery(q && q + ' '); };
  $('q-narrow').onclick = e => {
    const q = narrowed(e, state.query);
    if (q === null) return;
    el.q.value = state.query = q;
    el.list.scrollTop = 0;
    refreshList();
  };
  el.pList.addEventListener('mousemove', e => {
    const row = e.target.closest('[data-i]');
    if (row && +row.dataset.i !== pIndex) movePalette(+row.dataset.i - pIndex);
  });

  $('f-exit').onclick = () => toggleFocus(false);
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && el.app.classList.contains('focus')) toggleFocus(false);
  });

  live.mount(el.live, {
    change: src => {
      el.editor.value = src;
      onInput();
    },
    link: followLink,
    tag: filterTag,
    move: () => { requestAnimationFrame(markOutline); el.etools.classList.toggle('in-list', ['li', 'ol', 'task'].includes(live.caretKind())); },
    key: () => loaded,
  });
  live.setSource(el.editor.value);
  live.mount(el.live2, {
    change: src => {
      if (!split) return;
      paneRecord(el.live2, split.src);
      split.src = src;
      clearTimeout(split.timer);
      split.timer = setTimeout(commitSplit, 180);
    },
    link: followLink,
    tag: filterTag,
    move: () => {},
    key: () => split?.id,
  });
  live.mount(el.peek, {
    change: src => {
      if (!peek) return;
      paneRecord(el.peek, peek.src);
      peek.src = src;
      clearTimeout(peek.timer);
      peek.timer = setTimeout(commitPeek, 300);
    },
    link: t => { closePeek(); graph.close(); followLink(t); },
    tag: t => { closePeek(); graph.close(); filterTag(t); },
    move: () => {},
  });
  live.mount(el.hdoc, { change: () => {}, link: () => {}, tag: () => {}, move: () => {} });
  live.setBlockMenu((d, x, y) => blockMenu(d, x + 14, y + 10));
  live.setSource(el.editor.value);
  bindSettingsUI();
  bindView();
  bindContextMenu();
  bindBubble();
  bindGlobalKeys();
  bindPhone();
  store.on((type, n) => {
    if (type === 'flushed') return paintPos();
    if (type === 'editing') return;
    if (type === 'remote') return n !== loaded && setFresh(n, true);
    if (type === 'adopting') return (n === loaded || n === split?.id) && commit();
    if (n && typeof n === 'object' && (type === 'purged' || n.deleted) && state.tabs.includes(n.id)) return closeTab(n.id);
    if (type === 'adopted' && n.id === split?.id && n.body !== split.src) return loadSplit();
    if (type === 'adopted' && n.id === loaded && n.body !== el.editor.value) return loadActive();
    if ((type === 'created' || type === 'updated' || type === 'deleted') && state.tabs.includes(n?.id)) tabsSoon();
  });
}

const hideBubble = () => { if (!el.bubble.hidden) el.bubble.hidden = true; };
let pointer = { x: 0, y: 0 };

function activeCmds() {
  if (state.mode === 'live') return live.active();
  const [src, s, e] = [el.editor.value, el.editor.selectionStart, el.editor.selectionEnd];
  const on = new Set();
  const inner = src.slice(s, e);
  for (const [cmd, m] of [['bold', '**'], ['italic', '*'], ['strike', '~~'], ['code', '`'], ['mark', '=='], ['link', '[[']]) {
    const close = cmd === 'link' ? ']]' : m;
    if (cmd === 'italic' && on.has('bold') && src.slice(s - 3, s) !== '***') continue;
    if ((src.slice(s - m.length, s) === m && src.slice(e, e + close.length) === close)
      || (inner.length >= m.length + close.length && inner.startsWith(m) && inner.endsWith(close))) on.add(cmd);
  }
  const line = src.slice(src.lastIndexOf('\n', s - 1) + 1);
  if (/^#\s/.test(line)) on.add('h1');
  if (/^##\s/.test(line)) on.add('h2');
  if (/^\s*>/.test(line)) on.add('quote');
  return on;
}

function showBubble() {
  let rect;
  if (state.mode === 'source') {
    if (document.activeElement !== el.editor || el.editor.selectionStart === el.editor.selectionEnd) return hideBubble();
    rect = { left: pointer.x - 60, top: pointer.y - 16, width: 120, bottom: pointer.y };
  } else {
    if (!document.activeElement?.closest('#live, #live2, #peek-live')) return hideBubble();
    rect = live.selectionRect();
    if (!rect || (isMobile() && (state.side || state.rail)) || !el.palette.hidden) return hideBubble();
  }
  const on = activeCmds();
  for (const b of el.bubble.querySelectorAll('[data-cmd]')) b.classList.toggle('on', on.has(b.dataset.cmd));
  el.bubble.hidden = false;
  el.bubble.classList.toggle('dock', docked());
  if (docked()) return dockBubble();
  const w = el.bubble.offsetWidth;
  const h = el.bubble.offsetHeight;
  const mid = rect.left + rect.width / 2;
  const x = Math.min(innerWidth - w - 8, Math.max(8, mid - w / 2));
  const below = rect.top - h - 10 < 8;
  const y = below ? rect.bottom + 10 : rect.top - h - 10;
  el.bubble.classList.toggle('below', below);
  el.bubble.style.setProperty('--ax', Math.min(w - 20, Math.max(10, mid - x - 5)) + 'px');
  el.bubble.style.transform = 'translate(' + x + 'px,' + y + 'px)';
}

const docked = () => isPhone() || matchMedia('(pointer: coarse)').matches;

function dockBubble() {
  const vv = window.visualViewport;
  let bottom = vv ? vv.offsetTop + vv.height : innerHeight;
  for (const b of [el.mnav, el.etools]) { const r = b.getBoundingClientRect(); if (r.height && r.top < bottom && r.bottom > bottom - 80) bottom = r.top; }
  el.bubble.style.transform = 'translateY(' + (bottom - el.bubble.offsetHeight - 8) + 'px)';
}

const SORTS_LINES = [['az', 'Sort lines A → Z'], ['za', 'Sort lines Z → A'], ['dedupe', 'Remove duplicate lines'], ['done', 'Checked to-dos to the bottom']];

function sortLines(mode, ed = state.mode === 'live' ? null : el.editor) {
  if (loaded && isLocked(loaded)) return toast('This note is locked');
  let res;
  if (ed !== el.editor) res = live.sortBlocks(mode, ed || undefined);
  else {
    const t = el.editor, v = t.value;
    let a = v.lastIndexOf('\n', t.selectionStart - 1) + 1, b = v.indexOf('\n', t.selectionEnd > t.selectionStart && v[t.selectionEnd - 1] === '\n' ? t.selectionEnd - 1 : t.selectionEnd);
    if (b < 0) b = v.length;
    if (t.selectionStart === t.selectionEnd) {
      const p = v.lastIndexOf('\n\n', t.selectionStart - 1), q = v.indexOf('\n\n', t.selectionStart);
      a = p < 0 ? 0 : p + 2;
      b = q < 0 ? v.length : q;
    }
    const lines = v.slice(a, b).split('\n'), key = l => l.replace(live.LEAD_MD, '').trim().toLowerCase();
    if (lines.length < 2) return toast('Select the lines to sort');
    let out = lines;
    if (mode === 'az' || mode === 'za') { out = [...lines].sort((x, y) => key(x).localeCompare(key(y), undefined, { numeric: true, sensitivity: 'base' })); if (mode === 'za') out.reverse(); }
    else if (mode === 'dedupe') { const seen = new Set(); out = lines.filter(l => !l.trim() || (!seen.has(key(l)) && seen.add(key(l)))); }
    else out = [...lines.filter(l => !/^\s*[-*+]\s+\[[xX]\]/.test(l)), ...lines.filter(l => /^\s*[-*+]\s+\[[xX]\]/.test(l))];
    t.setRangeText(out.join('\n'), a, b, 'select');
    onInput();
    res = { count: lines.length, removed: lines.length - out.length };
  }
  if (!res) return toast('Put the caret in a list, or select the lines to sort');
  toast(mode === 'dedupe' ? (res.removed ? `Removed ${num(res.removed)} duplicate${res.removed === 1 ? '' : 's'}` : 'No duplicates') : `Sorted ${num(res.count)} lines`);
}

function runFormat(cmd) {
  const pane = [el.live2, el.peek].find(h => h.contains(document.activeElement));
  const id = pane ? (pane === el.live2 ? split?.id : peek?.id) : loaded;
  if (id && isLocked(id)) return;
  if (pane || state.mode === 'live') return live.format(cmd);
  if (cmd === 'clear') {
    const t = el.editor, a = t.selectionStart, b = t.selectionEnd;
    if (a === b) return;
    const plain = t.value.slice(a, b).split('\n').map(l => l.replace(/^(\s*)(?:#{1,6}\s+|>\s?)/, '$1')
      .replace(/==\{[a-z]+\}|\*\*|__|~~|==|`/g, '').replace(/(^|[^\w\\*])[*_](?=\S)|(?<=\S)[*_](?=[^\w*]|$)/g, '$1')).join('\n');
    t.setRangeText(plain, a, b, 'select');
    t.focus();
    return onInput();
  }
  if (cmd.startsWith('mark:')) return wrap(`=={${cmd.slice(5)}}`, '==');
  const out = applyFormat(cmd, el.editor.value, el.editor.selectionStart, el.editor.selectionEnd);
  el.editor.value = out.src;
  el.editor.focus();
  el.editor.setSelectionRange(out.start, out.end);
  onInput();
}

function bindBubble() {
  addEventListener('pointerdown', e => {
    pointer = { x: e.clientX, y: e.clientY };
    if (!el.bubble.contains(e.target)) hideBubble();
  }, true);
  for (const ev of ['mouseup', 'keyup', 'touchend'])
    addEventListener(ev, e => {
      if (el.bubble.contains(e.target)) return;
      if (e.type === 'keyup' && !e.shiftKey && !(e.ctrlKey || e.metaKey)) return;
      setTimeout(showBubble, 0);
    });
  el.bubble.addEventListener('mousedown', e => e.preventDefault());
  el.bubble.addEventListener('click', e => {
    const b = e.target.closest('[data-cmd]');
    if (!b) return;
    runFormat(b.dataset.cmd);
    setTimeout(showBubble, 0);
  });
  addEventListener('scroll', () => docked() || hideBubble(), true);
  let t = 0;
  document.addEventListener('selectionchange', () => {
    if (!docked()) return;
    clearTimeout(t);
    t = setTimeout(showBubble, 120);
  });
  const reflow = () => !el.bubble.hidden && el.bubble.classList.contains('dock') && dockBubble();
  window.visualViewport?.addEventListener('resize', reflow);
  window.visualViewport?.addEventListener('scroll', reflow);
}

let ctxBack = null, ctxAt = 0, ctxPos = [0, 0], ctxCancel = null;
const settleChoice = () => { const f = ctxCancel; ctxCancel = null; f?.(); };
const closeCtx = () => {
  settleChoice();
  if (el.ctx.hidden) return;
  closeSub();
  el.ctx.hidden = true;
  menuUnguard();
  if (inMenu(document.activeElement) && ctxBack?.isConnected) ctxBack.focus({ preventScroll: true });
  ctxBack = null;
};

function openCtx(x, y, id, from) {
  const n = store.notes.get(id), pins = pinsHere(), at = pins.indexOf(id);
  if (!n) return;
  // A phone's ⋯ menu fits one screen: what the title bar already does is left out, and the rest waits under More.
  const phone = from === 'more' && isPhone();
  const icon = [n.icon ? 'Change icon…' : 'Add icon…', 'smile', () => iconPicker(x, y, id)], dots = ['Color label', 'dots', k => setLabel([id], k), store.meta(n).label];
  const copy = text => navigator.clipboard && navigator.clipboard.writeText(text).then(() => toast('Copied'));
  const opens = [
    from === 'list' && !isPhone() && ['New tab', 'newtab', () => openNote(id, { focus: true })],
    id !== loaded && id !== split?.id && !isPhone() && ['Split view', 'split', () => openSplit(id)],
    !isPhone() && !SOLO && ['New window', 'window', () => onCommand('open-window', id)],
  ].filter(Boolean);
  const items = n.deleted
    ? [['Restore', 'restore', () => { store.restore(id); refreshList(); toast(`Restored “${n.title || 'Untitled'}”`, 6000, { label: 'Open', run: () => openNote(id) }); }],
       null,
       ['Delete forever', 'trash', () => onCommand('purge-many', [id]), 1]]
    : [...from === 'more' && id === loaded && el.app.classList.contains('bar-tools') && !readOnly() ? [['Format and insert', 'text', styleItems(true)], null] : [],
       ...phone ? [
         ['Search and commands', 'search', () => openPalette()],
         ['Find in note', 'find', () => openFind()],
         ['Outline and details', 'rail', () => toggleRail(true)]] : [],
       ...from === 'more' && !isPhone() && !state.modeBtns ? [
         [state.mode === 'live' ? 'Show Markdown source' : 'Back to Live preview', state.mode === 'live' ? 'source' : 'live', () => setMode(state.mode === 'live' ? 'source' : 'live')],
         null] : [],
       from === 'more' && (!phone || state.reading) && [state.reading ? 'Back to editing' : 'Reading view', 'live', () => toggleReading()],
       navigator.share && docked() && ['Share…', 'share', () => shareNote(id)],
       from === 'more' && !phone && ['Word goal…', 'goal', () => setGoal(id)],
       isTemplate(n) && ['Use this template', 'template', () => onCommand('use-template', id)],
       isTemplate(n) && null,
       opens.length > 0 && ['Open in', 'open', opens],
       from === 'tab' && null,
       from === 'tab' && [state.ptabs.includes(id) ? 'Unpin tab' : 'Pin tab', 'star', () => togglePinTab(id)],
       from === 'tab' && ['Close tab', 'x', () => closeTab(id)],
       from === 'tab' && state.tabs.length > 1 && ['Close other tabs', 'x', () => { openNote(id); closeTabs(state.tabs.filter(t => t !== id)); }],
       from === 'tab' && state.tabs.indexOf(id) < state.tabs.length - 1 && ['Close tabs to the right', 'x', () => closeTabs(state.tabs.slice(state.tabs.indexOf(id) + 1))],
       from === 'tab' && ['Close all tabs', 'x', () => closeTabs([...state.tabs])],
       null,
       !phone && [n.pinned ? 'Unpin' : 'Pin', 'star', () => { store.update(id, { pinned: !n.pinned }, { keep: true }); refreshList(); if (id === state.active) loadActive(); }],
       from === 'list' && at > 0 && ['Move up', 'above', () => nudgePin(id, -1)],
       from === 'list' && at > -1 && at < pins.length - 1 && ['Move down', 'below', () => nudgePin(id, 1)],
       ['Rename…', 'pencil', () => renameNote(id)],
       !phone && icon,
       !phone && dots,
       !phone && null,
       ['Add a tag…', 'tag', () => pickTag([id])],
       ['Move to folder…', 'folder', () => folderMenu(x, y, id)],
       ['Duplicate', 'dup', () => duplicateNote(id)],
       phone && dots,
       from === 'list' && ['Select', 'select', () => { if (!picked.size && !isMobile() && state.active && state.active !== id && rows.some(r => r.id === state.active)) picked.add(state.active); picked.add(id); anchor = id; paintSel(); isMobile() ? toast('Tap notes to add or remove them') : toast(keyText('Ctrl-click to add notes, Shift-click for a range'), 3000); }],
       ['More', 'more', [
         ...phone ? [
           !state.reading && ['Reading view', 'live', () => toggleReading()],
           [state.mode === 'live' ? 'Show Markdown source' : 'Back to Live preview', state.mode === 'live' ? 'source' : 'live', () => setMode(state.mode === 'live' ? 'source' : 'live')],
           icon,
           ['Word goal…', 'goal', () => setGoal(id)],
           null] : [],
         ['Version history…', 'history', () => openHistory(id)],
         !isTemplate(n) && ['Save as template', 'template', () => onCommand('save-template', id)],
         null,
         ['Copy as [[link]]', 'link', () => copy('[[' + n.title + ']]')],
         ['Copy as Markdown', 'source', () => copy(n.body)],
         null,
         files.of(id) && [`Save to ${files.of(id).name}`, 'down', () => onCommand('save-file', id)],
         files.of(id) && ['Unlink file', 'x', () => onCommand('unlink-file', id)],
         ['Export .md', 'save', () => onCommand('export-note', id)],
         ['Export PDF', 'print', () => onCommand('export-pdf', id)]]],
       null,
       !phone && [store.meta(n).locked ? 'Unlock note' : 'Lock note', store.meta(n).locked ? 'unlock' : 'lock', () => lockNote(id, !store.meta(n).locked)],
       [store.meta(n).archived ? 'Unarchive' : 'Archive', 'archive', () => archive([id], !store.meta(n).archived)],
       ['Delete', 'trash', () => onCommand('delete', id), 1]];
  openMenu(x, y, items);
}

function retitle(body, title) {
  const lines = body.split('\n');
  if (/^#{1,6}\s*$/.test(lines[0])) { lines[0] = '# ' + title; return lines.join('\n'); }
  const i = lines.findIndex(l => l.trim());
  const h = i > -1 && /^#{1,6}\s+/.exec(lines[i]);
  if (h) { lines[i] = h[0] + title; return lines.join('\n'); }
  return '# ' + title + (body.trim() ? '\n\n' + body : '');
}

function duplicateNote(id) {
  const n = store.notes.get(id);
  if (!n) return;
  const dup = store.create({ body: /^#{1,6}\s/.test(n.body.split('\n').find(l => l.trim()) || '') ? retitle(n.body, `${n.icon ? n.icon + ' ' : ''}${n.title} copy`) : n.body, pinned: n.pinned, folder: n.folder, color: n.color });
  refreshList();
  openNote(dup.id, { focus: true });
}

async function renameNote(id) {
  if (!lockedOut([id]).length) return;
  commit();
  const n = store.notes.get(id);
  if (!n) return;
  const old = n.title;
  const named = old !== 'Untitled' || !!n.body.trim();
  const input = await modal({ title: 'Rename note', value: named ? old : '', placeholder: 'Note title', ok: 'Rename' });
  const title = (input || '').replace(/[\r\n[\]|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!title || !store.notes.get(id) || title === old) return;
  commit();
  const linked = named && store.byTitle(old) === n ? store.backlinks(id) : [];
  store.update(id, { body: retitle(n.body, title) });
  const re = new RegExp('\\[\\[\\s*' + old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*(\\\\?\\|[^\\]]*)?\\]\\]', 'gi');
  let moved = 0;
  for (const b of linked) {
    if (isLocked(b.id)) continue;
    const body = b.body.replace(re, (_, alias) => '[[' + title + (alias || '') + ']]');
    if (body !== b.body) { store.update(b.id, { body }); moved++; }
  }
  if ([id, ...linked.map(b => b.id)].some(x => x === loaded || x === split?.id)) reload();
  paintTabs();
  refreshList();
  toast(moved ? `Renamed · updated links in ${num(moved)} note${moved === 1 ? '' : 's'}` : 'Renamed');
}

export const chooseFrom = items => new Promise(res => {
  openMenu(...menuAt().slice(0, 2), items.map(it => it && [it[0], it[2] || 'note', () => res(it[1])]), menuAt()[2]);
  ctxCancel = () => res(null);
});

let ptr = { x: 0, y: 0, el: null, at: 0 };
addEventListener('pointerdown', e => { if (!inMenu(e.target)) ptr = { x: e.clientX, y: e.clientY, el: e.target.closest?.('button, .row, .tab, .pal-row, [data-quick]'), at: Date.now() }; }, true);

function menuAt() {
  if (Date.now() - ptr.at > 1500) return [innerWidth / 2 - 130, Math.max(80, innerHeight / 4)];
  const r = ptr.el?.isConnected && ptr.el.getBoundingClientRect();
  return r && r.width ? [r.left, r.bottom + 6, r.top - 6] : [ptr.x, ptr.y];
}

const MENU_KEYS = { 'Reading view': 'reading', 'Back to editing': 'reading', 'New note': 'new', 'Today’s note': 'today', Settings: 'settings', 'Close tab': 'close-tab', 'Find in note': 'find', 'Version history…': 'history', 'Split view': 'split', Pin: 'pin', Unpin: 'pin', 'Lock note': 'lock', 'Unlock note': 'lock', 'Move to folder…': 'move-note', 'Color label…': 'label-note', 'Add a tag…': 'tag-note' };
const EDIT_KEYS = { Undo: 'Ctrl+Z', Redo: 'Ctrl+Shift+Z', Cut: 'Ctrl+X', Copy: 'Ctrl+C', Paste: 'Ctrl+V', 'Paste as plain text': 'Ctrl+Shift+V', 'Select all': 'Ctrl+A', Bold: 'Ctrl+B', Italic: 'Ctrl+I', 'Link to note': 'Ctrl+Shift+K' };
const menuKey = label => { const k = keymap()[MENU_KEYS[label]] || EDIT_KEYS[label]; return k ? `<span class="ck">${keys(k.split(/\+(?!$)/))}</span>` : ''; };

const CHECKM = ICON.check;
const CHEVR = icon('chevright', 'cs');
const isPicked = it => it && /^[●✓] /.test(it[0]);
const menuItems = list => list.filter(it => Array.isArray(it) || it === null).filter((it, i, a) => it || (i > 0 && a[i - 1] && a.slice(i + 1).some(Boolean)));
// [label, 'dots', key => …, picked] is one row of label colours, like Finder's tags. A menu whose rows have icons keeps the column for rows without one.
const menuHtml = items => { const col = items.some(it => it && (ICON[it[1]] || it[1].startsWith('dot:'))); return items.map((it, i) => {
  if (!it) return '<div class="csep"></div>';
  if (it[1] === 'head') return `<div class="chead">${escapeHtml(it[0])}</div>`;
  if (it[1] === 'dots') return `<div class="cdots" role="group" aria-label="${escapeAttr(it[0])}">${Object.entries(store.LABELS).map(([k, c]) => `<button data-i="${i}" data-dot="${k}" style="--c:${c}" title="${k[0].toUpperCase() + k.slice(1)}${k === it[3] ? ' (click to clear)' : ''}" aria-label="${k} label" aria-pressed="${k === it[3]}"><i></i></button>`).join('')}</div>`;
  const on = isPicked(it), label = on ? it[0].slice(2) : it[0], sub = Array.isArray(it[2]);
  return `<button data-i="${i}"${it[3] ? ' class="dgr"' : ''}${on ? ' aria-current="true"' : ''}${sub ? ' data-sub aria-haspopup="menu"' : ''}>${it[1].startsWith('dot:') ? `<i class="cdot" style="--c:${escapeAttr(it[1].slice(4))}"></i>` : ICON[it[1]] || (col ? '<i class="cnone"></i>' : '')}<span class="cl">${escapeHtml(label)}</span>${sub ? CHEVR : menuKey(label)}${on ? `<span class="cm">${CHECKM}</span>` : ''}</button>`;
}).join(''); };

const inMenu = t => el.ctx.contains(t) || ctxSub.contains(t);
const ctxSub = Object.assign(document.createElement('div'), { id: 'ctxsub', className: 'ctxmenu', hidden: true });
let subOf = null, subT = 0;
const closeSub = () => { clearTimeout(subT); subOf?.classList.remove('open'); subOf = null; ctxSub.hidden = true; };
function pickItem(it) {
  closeSub();
  ctxBack = null; ctxCancel = null; el.ctx.hidden = true; menuUnguard();
  Array.isArray(it[2]) ? openMenu(...ctxPos, it[2]) : it[2]();
}
function openSub(b, it, focus) {
  clearTimeout(subT);
  if (subOf !== b) {
    closeSub();
    const items = menuItems(it[2]);
    ctxSub.innerHTML = menuHtml(items);
    ctxSub.classList.toggle('mac', MAC);
    ctxSub.style.maxHeight = innerHeight - 12 + 'px';
    if (!ctxSub.isConnected) el.ctx.after(ctxSub);
    ctxSub.hidden = false;
    const r = b.getBoundingClientRect(), m = el.ctx.getBoundingClientRect(), w = ctxSub.offsetWidth, h = ctxSub.offsetHeight;
    const left = m.right + w + 2 > innerWidth - 6 ? Math.max(6, m.left - w - 2) : m.right + 2;
    ctxSub.style.transform = `translate(${left}px,${Math.max(6, Math.min(r.top - 6, innerHeight - h - 6))}px)`;
    ctxSub.onclick = e => { const s = e.target.closest('[data-i]'); if (s) pickItem(items[+s.dataset.i]); };
    subOf = b;
    b.classList.add('open');
  }
  if (focus) ctxSub.querySelector('button')?.focus({ preventScroll: true });
}

function openMenu(x, y, list, above, grid = false) {
  settleChoice();
  closeSub();
  const items = menuItems(list);
  el.ctx.innerHTML = menuHtml(items);
  el.ctx.classList.toggle('mac', MAC);
  const vv = visualViewport, vh = vv ? vv.height : innerHeight, vt = vv ? vv.offsetTop : 0, low = isPhone();
  el.ctx.classList.toggle('low', low);
  el.ctx.classList.toggle('grid', low && grid);
  el.ctx.style.maxHeight = (low ? vh * .9 : vh - 12) + 'px';
  ctxAt = Date.now();
  el.ctx.hidden = false;
  el.ctx.scrollTop = 0;
  const w = el.ctx.offsetWidth;
  const h = el.ctx.offsetHeight;
  const top = low ? vt + vh - h : y + h > vt + vh - 6 && above !== undefined && above - h > vt + 6 ? above - h : Math.max(vt + 6, Math.min(y, vt + vh - h - 6));
  ctxPos = [low ? x : Math.max(6, Math.min(x, innerWidth - w - 6)), low ? y : top];
  el.ctx.style.transform = low ? 'translateY(' + top + 'px)' : 'translate(' + ctxPos[0] + 'px,' + top + 'px)';
  const at = t => { const b = t.closest?.('[data-i]'); return b && [b, items[+b.dataset.i]]; };
  el.ctx.onclick = e => {
    if (e.target.closest('.chead')) return;
    const [b, it] = at(e.target) || [];
    if (!b) return e.target.closest('.cdots') ? undefined : closeCtx();
    if (b.dataset.dot) return pickItem([, , () => it[2](b.dataset.dot === it[3] ? null : b.dataset.dot)]);
    if (Array.isArray(it[2]) && !docked()) return openSub(b, it, e.detail === 0);
    pickItem(it);
  };
  // Moving diagonally towards an open submenu crosses other rows, so they take a moment to close it.
  el.ctx.onpointerover = e => {
    if (docked()) return;
    const [b, it] = at(e.target) || [];
    if (!b || b === subOf) return clearTimeout(subT);
    clearTimeout(subT);
    subT = setTimeout(() => Array.isArray(it[2]) ? openSub(b, it) : closeSub(), subOf ? 220 : 90);
  };
  ctxSub.onpointerover = () => clearTimeout(subT);
  el.ctx.onkeydown = e => { if (e.key !== 'ArrowRight') return; const [b, it] = at(e.target) || []; if (b && Array.isArray(it[2])) { e.preventDefault(); openSub(b, it, true); } };
  menuGuard();
  ctxBack = inMenu(document.activeElement) ? ctxBack : document.activeElement;
  if (!docked()) el.ctx.querySelector('button')?.focus({ preventScroll: true });
}

function onWord(e, host) {
  if (!state.spell || !host.isContentEditable || !getSelection().isCollapsed) return false;
  const r = document.caretRangeFromPoint?.(e.clientX, e.clientY), n = r?.startContainer, o = r?.startOffset ?? 0;
  if (!n || n.nodeType !== 3 || !host.contains(n) || n.parentElement.closest('code, a, td, th, .fn, .co, .nospell, [contenteditable="false"], [data-k="code"]')) return false;
  // The nearest caret spot can be far from the pointer (the empty page below the text), so the letter has to be under it.
  const hit = i => {
    if (!/\p{L}/u.test(n.data[i] || '')) return false;
    const c = document.createRange();
    c.setStart(n, i); c.setEnd(n, i + 1);
    return [...c.getClientRects()].some(b => e.clientX >= b.left - 2 && e.clientX <= b.right + 2 && e.clientY >= b.top - 2 && e.clientY <= b.bottom + 2);
  };
  return hit(o) || hit(o - 1);
}

function openAppMenu(x, y, ed) {
  const sel = getSelection(), keep = ed && ed !== el.editor && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  const text = ed === el.editor ? el.editor.value.slice(el.editor.selectionStart, el.editor.selectionEnd) : ed ? sel.toString() : '';
  const back = () => {
    if (ed === el.editor) return el.editor.focus();
    ed.focus({ preventScroll: true });
    if (keep) { sel.removeAllRanges(); sel.addRange(keep); }
  };
  const locked = ed && ((loaded && isLocked(ed === el.live2 ? split?.id : loaded)) || state.reading || (ed !== el.editor && !ed.isContentEditable) || ed.readOnly);
  const word = text.trim();
  const tbl = ed && ed !== el.editor && !locked && live.inTable(ed), table = op => { back(); live.tableOp(op, ed); };
  openMenu(x, y, [
    ed && !locked && text && ['Cut', 'cut', () => { back(); document.execCommand('cut'); }],
    ed && text && ['Copy', 'copy', () => { back(); document.execCommand('copy'); }],
    ed && !locked && ['Paste', 'paste', () => pasteFromMenu(ed, back)],
    ed && !locked && ['Paste as plain text', 'pasteplain', () => pasteFromMenu(ed, back, true)],
    ed && ['Select all', 'all', () => { back(); document.execCommand('selectAll'); }],
    ed && !locked && text ? null : false,
    ed && !locked && text && ['Bold', 'bold', () => { back(); runFormat('bold'); }],
    ed && !locked && text && ['Italic', 'italic', () => { back(); runFormat('italic'); }],
    ed && !locked && text && ['Clear formatting', 'clear', () => { back(); runFormat('clear'); }],
    ed && !locked && text && ['Link to note', 'link', () => { back(); runFormat('link'); }],
    ed && /^[\p{L}\p{N}'’-]{1,40}$/u.test(word) && ['Ignore spelling', 'spell', () => ignoreSelection(word)],
    ed && !locked && ['Sort lines…', 'sort', () => { const [mx, my] = ctxPos; openMenu(mx, my, SORTS_LINES.map(([m, label]) => [label, '', () => { back(); sortLines(m, ed); }])); }],
    null,
    tbl && ['Table', 'table', [
      ['Insert row above', 'above', () => table('row-above')],
      ['Insert row below', 'below', () => table('row-below')],
      ['Insert column left', 'left', () => table('col-left')],
      ['Insert column right', 'right', () => table('col-right')],
      null,
      ['Delete row', 'trash', () => table('del-row'), 1],
      ['Delete column', 'trash', () => table('del-col'), 1],
      ['Delete table', 'trash', () => table('table'), 1],
    ]],
    tbl ? null : false,
    ['New note', 'plus', () => onCommand('new')],
    ['Today’s note', 'cal', () => onCommand('today')],
    ['New from template…', 'template', () => onCommand('from-template')],
    ['Tasks', 'select', () => openTodos()],
    ['Settings', 'gear', () => openSettings()],
  ]);
}

const media = t => t.closest?.(':is(#live, #live2, #peek-live, #h-doc) :is(img, video):not(.held, .att-wait)');

let lb = { list: [], i: 0 };

function openLightbox(m) {
  const host = m.closest('#live, #live2, #peek-live, #h-doc') || document;
  lb = { list: [...host.querySelectorAll('img:not(.held):not(.att-wait)')].filter(x => x.currentSrc || x.src), i: 0 };
  lb.i = Math.max(0, lb.list.indexOf(m));
  if (!lb.list.length) return;
  $('lightbox').hidden = false;
  layerPush('lightbox');
  paintLightbox();
}

function paintLightbox() {
  const m = lb.list[lb.i];
  $('lb-img').src = m.currentSrc || m.src;
  $('lb-img').alt = m.alt || '';
  $('lb-cap').textContent = (m.alt || m.title || '').replace(/\|\d+$/, '');
  $('lb-n').textContent = lb.list.length > 1 ? `${lb.i + 1} / ${lb.list.length}` : '';
  $('lb-prev').hidden = $('lb-next').hidden = lb.list.length < 2;
}

function closeLightbox() {
  if ($('lightbox').hidden) return;
  $('lightbox').hidden = true;
  $('lb-img').removeAttribute('src');
  layerPop('lightbox');
}

const stepLightbox = d => { lb.i = (lb.i + d + lb.list.length) % lb.list.length; paintLightbox(); };

function bindLightbox() {
  $('lightbox').onclick = e => { if (!e.target.closest('button, img')) closeLightbox(); };
  let sw = null;
  $('lightbox').addEventListener('touchstart', e => { sw = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  $('lightbox').addEventListener('touchend', e => {
    const t = e.changedTouches[0], dx = sw && t.clientX - sw.x, dy = sw && t.clientY - sw.y;
    sw = null;
    if (lb.list.length > 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepLightbox(dx < 0 ? 1 : -1);
  }, { passive: true });
  $('lb-close').onclick = closeLightbox;
  $('lb-prev').onclick = () => stepLightbox(-1);
  $('lb-next').onclick = () => stepLightbox(1);
  addEventListener('keydown', e => {
    if ($('lightbox').hidden) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); stepLightbox(e.key === 'ArrowLeft' ? -1 : 1); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeLightbox(); }
  }, true);
  addEventListener('click', e => { const m = !docked() && !e.ctrlKey && !e.metaKey && media(e.target); if (m?.tagName === 'IMG') openLightbox(m); });
}

const TURN = [['p', 'Text'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['li', 'Bulleted list'], ['ol', 'Numbered list'], ['task', 'To-do list'], ['quote', 'Quote'], ['code', 'Code block']];

// `all` adds what the phone toolbar has its own buttons for: the desktop title bar has none (build 234), so ⋯ lists it all.
function styleItems(all = false) {
  const lv = state.mode === 'live', d = lv && live.caretBlock(), k = d && d.previousElementSibling ? d.dataset.k : '', sel = getSelection(), r = d && sel.rangeCount && sel.getRangeAt(0).cloneRange();
  const back = f => () => { if (r) { d.closest('.doc')?.focus({ preventScroll: true }); sel.removeAllRanges(); sel.addRange(r); } f(); }, set = c => back(() => insertKind(c));
  const kind = (t, label, ico) => !(lv && !k) && [(k === t || k === 'li' && t === 'ul' ? '● ' : '') + label, ico, set(t)];
  return [
    lv && kind('p', 'Text', 'text'), kind('h1', 'Heading 1', 'h1'), kind('h2', 'Heading 2', 'h2'), kind('h3', 'Heading 3', 'h3'),
    null,
    ['Bold', 'bold', set('bold')], ['Italic', 'italic', set('italic')], ['Strikethrough', 'strike', set('strike')], ['Highlight', 'mark', set('mark')], ['Inline code', 'source', set('code')],
    null,
    kind('ul', 'Bulleted list', 'ul'), kind('ol', 'Numbered list', 'ol'), kind('task', 'To-do list', 'task'), kind('quote', 'Quote', 'quote'),
    ...all ? [
      null,
      ['Link to note', 'link', set('link')], ['Tag', 'tag', set('tag')], ['Image or video', 'image', back(() => onCommand('media'))],
      null,
      ['Undo', 'undo', back(() => undoRedo(-1))], ['Redo', 'redo', back(() => undoRedo(1))],
    ] : [],
  ];
}

function styleMenu() {
  if (!loaded) return;
  if (isLocked(loaded)) return toast('This note is locked');
  const [x, y, above] = menuAt();
  openMenu(x, y, styleItems(), above, true);
}

function blockMenu(d, x, y, above) {
  const ed = d.closest('#live, #live2'), id = ed === el.live2 ? split?.id : loaded, editable = ed?.isContentEditable && !(id && isLocked(id));
  const op = o => live.blockOp(d, o), k = d.dataset.k, turn = editable && TURN.some(t => t[0] === k);
  const sel = getSelection(), keep = sel.rangeCount && sel.getRangeAt(0).cloneRange();
  const tbl = editable && k === 'table' && keep && d.contains(keep.startContainer) && live.inTable(ed);
  const table = o => { ed.focus({ preventScroll: true }); sel.removeAllRanges(); sel.addRange(keep); live.tableOp(o, ed); };
  openMenu(x, y, [
    ...tbl ? [
      ['Insert row above', 'above', () => table('row-above')],
      ['Insert row below', 'below', () => table('row-below')],
      ['Insert column left', 'left', () => table('col-left')],
      ['Insert column right', 'right', () => table('col-right')],
      ['Delete row', 'trash', () => table('del-row')],
      ['Delete column', 'trash', () => table('del-col')],
      null,
    ] : [],
    turn && ['Turn into…', 'turn', () => { const [mx, my] = ctxPos; openMenu(mx, my, TURN.map(([t, label]) => [(t === k ? '● ' : '') + label, { p: 'text', li: 'ul', code: 'source' }[t] || t, () => op(t)])); }],
    turn && null,
    editable && ['Duplicate', 'dup', () => op('dup')],
    ['Copy', 'copy', () => op('copy')],
    editable && null,
    editable && ['Move up', 'above', () => op('up')],
    editable && ['Move down', 'below', () => op('down')],
    editable && null,
    editable && ['Delete', 'trash', () => op('delete'), 1],
  ], above);
}

function mediaMenu(x, y, m) {
  const src = m.currentSrc || m.src, local = src.startsWith('blob:'), img = m.tagName === 'IMG';
  const ed = m.closest('#live, #live2'), id = ed === el.live2 ? split?.id : loaded, editable = ed && id && !isLocked(id) && ed.isContentEditable;
  const name = () => {
    const ext = (m.dataset.att || '').split('.')[1] || (img ? 'png' : 'mp4'), base = (m.alt || m.title || '').replace(/[\\/:*?"<>|]+/g, '').trim() || (img ? 'image' : 'video');
    return /\.\w{2,4}$/.test(base) ? base : base + '.' + ext;
  };
  const save = () => { const a = document.createElement('a'); a.href = src; a.download = name(); a.click(); };
  const share = async () => {
    const b = await (await fetch(src)).blob(), f = new File([b], name(), { type: b.type });
    try { await navigator.share({ files: [f] }); } catch (err) { if (err?.name !== 'AbortError') save(); }
  };
  const copy = async () => {
    try {
      let b = await (await fetch(src)).blob();
      if (b.type !== 'image/png') {
        const c = document.createElement('canvas');
        c.width = m.naturalWidth; c.height = m.naturalHeight;
        c.getContext('2d').drawImage(m, 0, 0);
        b = await new Promise(r => c.toBlob(r, 'image/png'));
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
      toast('Image copied');
    } catch { toast('Couldn’t copy the image here'); }
  };
  openMenu(x, y, [
    img && ['View full screen', 'focus', () => openLightbox(m)],
    local && [img ? 'Save image' : 'Save video', 'save', save],
    local && docked() && navigator.canShare && ['Share…', 'share', share],
    local && img && window.ClipboardItem && ['Copy image', 'copy', copy],
    !local && ['Open in browser', 'open', () => window.open(src, '_blank', 'noopener')],
    editable && img && null,
    ...editable && img ? [['Small', 240], ['Medium', 420], ['Large', 640], ['Original size', 0]].map(([l, w]) => [(live.mediaWidth(m) === w ? '● ' : '') + l, '', () => live.setMediaWidth(m, w)]) : [],
    editable && null,
    editable && [img ? 'Delete image' : 'Delete video', 'trash', () => {
      const prev = el.editor.value, main = ed === el.live;
      live.dropMedia(m);
      toast(img ? 'Image removed' : 'Video removed', 5000, main && { label: 'Undo', run: () => { if (loaded !== id) return; el.editor.value = prev; live.setSource(prev); onInput(); } });
    }, 1],
  ]);
}

async function pasteFromMenu(ed, back, lit = false) {
  const dt = new DataTransfer();
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) for (const type of it.types) if (type === 'text/plain' || (type === 'text/html' && !lit)) dt.setData(type, await (await it.getType(type)).text());
  } catch {
    try { dt.setData('text/plain', await navigator.clipboard.readText()); } catch { return toast(keyText('Press Ctrl+V to paste — the clipboard isn’t readable from this menu here')); }
  }
  back();
  if (lit) ed === el.editor ? (srcPlainAt = Date.now()) : live.pastePlain();
  const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
  (ed === el.editor ? el.editor : getSelection().anchorNode?.parentElement || ed).dispatchEvent(ev);
  if (ed === el.editor && !ev.defaultPrevented) {
    el.editor.setRangeText(dt.getData('text/plain'), el.editor.selectionStart, el.editor.selectionEnd, 'end');
    onInput();
  }
}

function bindContextMenu() {
  el.ctx.addEventListener('mousedown', e => docked() && e.preventDefault());
  for (const box of [el.ctx, ctxSub]) box.addEventListener('keydown', e => {
    const dot = document.activeElement?.dataset.dot && document.activeElement;
    if (dot && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); return (e.key === 'ArrowLeft' ? dot.previousElementSibling : dot.nextElementSibling)?.focus(); }
    const bs = [...box.querySelectorAll('button:not([data-dot] + [data-dot])')], i = bs.indexOf(dot ? dot.parentNode.firstElementChild : document.activeElement);
    const go = j => { e.preventDefault(); e.stopPropagation(); bs[(j + bs.length) % bs.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i < 0 ? bs.length - 1 : i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(bs.length - 1);
    else if (box === ctxSub && (e.key === 'ArrowLeft' || e.key === 'Escape')) { const b = subOf; e.preventDefault(); e.stopPropagation(); closeSub(); b?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); closeCtx(); }
  });
  el.list.addEventListener('contextmenu', e => {
    const row = e.target.closest('.row');
    if (!row) return;
    e.preventDefault();
    openCtx(e.clientX, e.clientY, row.dataset.id, 'list');
  });
  el.tabs.addEventListener('contextmenu', e => {
    const tab = e.target.closest('.tab');
    if (!tab) return;
    e.preventDefault();
    openCtx(e.clientX, e.clientY, tab.dataset.id, 'tab');
  });
  addEventListener('pointerdown', e => {
    if (inMenu(e.target)) return;
    if (!el.ctx.hidden && el.ctx.classList.contains('low')) { e.preventDefault(); guardTap(); }
    closeCtx();
  }, true);
  addEventListener('contextmenu', e => {
    const m = media(e.target);
    if (m && !e.defaultPrevented && !e.shiftKey) { e.preventDefault(); return mediaMenu(e.clientX, e.clientY, m); }
    if (e.defaultPrevented || e.shiftKey || inMenu(e.target) || isMobile() || e.pointerType === 'touch') return;
    const t = e.target, host = t.closest?.('#live, #live2');
    if (!host && t !== el.editor && t.closest?.('input, textarea, select, [contenteditable="true"], .overlay:not(#palette), #ctxmenu')) return;
    if (host && onWord(e, host)) return;
    e.preventDefault();
    openAppMenu(e.clientX, e.clientY, host || (t === el.editor ? el.editor : null));
  });
  addEventListener('click', e => { const m = docked() && media(e.target); if (m?.tagName === 'IMG') mediaMenu(e.clientX, e.clientY, m); });
  addEventListener('scroll', e => e.target !== el.tabs && !inMenu(e.target) && closeCtx(), true);
  addEventListener('resize', () => Date.now() - ctxAt > 700 && closeCtx());
}

const RUN = {
  palette: () => el.palette.hidden ? openPalette() : dismissPalette(),
  help: () => $('keysheet').hidden ? openKeySheet() : closeKeySheet(),
  switch: () => el.palette.hidden ? openPalette('', 'notes') : closePalette(),
  new: () => onCommand('new'),
  'close-tab': () => state.active && closeTab(state.active),
  'reopen-tab': reopenTab,
  'next-tab': () => cycleTab(1),
  'prev-tab': () => cycleTab(-1),
  tabs: () => isPhone() ? openSheet() : openTabList(),
  split: toggleSplit,
  search: focusSearch,
  mode: () => setMode(state.mode === 'live' ? 'source' : 'live'),
  sidebar: () => toggleSide(),
  focus: () => toggleFocus(),
  pin: () => onCommand('pin'),
  lock: toggleLock,
  today: () => onCommand('today'),
  'prev-day': () => onCommand('prev-day'),
  'next-day': () => onCommand('next-day'),
  save: () => { commit(); store.flush(); files.of(state.active) ? onCommand('save-file') : toast('Saved'); },
  settings: () => el.settings.hidden ? openSettings() : closeSettings(),
  find: () => el.findbar.hidden ? openFind() : $('find-q').focus(),
  'search-all': () => el.palette.hidden || pScope !== 'text' ? openPalette(selText().split('\n')[0].slice(0, 80), 'text') : closePalette(),
  'open-file': () => onCommand('open-file'),
  graph: () => graph.isOpen() ? graph.close() : openGraph(),
  wrap: () => togglePref('wrap'),
  lines: () => togglePref('lines'),
  history: () => el.history.hidden ? openHistory() : closeHistory(),
  reading: () => toggleReading(),
  back: () => jumpBack(-1),
  forward: () => jumpBack(1),
  home: () => { goHome(); if (isPhone()) toggleSide(false); },
  tasks: () => el.todos.hidden ? openTodos() : closeTodos(),
  calendar: () => $('cal').hidden ? openCalendar() : closeCalendar(),
  tidy: () => $('tidy').hidden ? openTidy() : closeTidy(),
  'move-note': () => state.active && pickFolder([state.active]),
  'label-note': () => state.active && pickLabel([state.active]),
  'tag-note': () => state.active && pickTag([state.active]),
  'clear-format': () => runFormat('clear'),
};

function bindGlobalKeys() {
  addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    const inEditor = document.activeElement === el.editor || el.live.contains(document.activeElement);
    const ws = wsMods() && /^Digit[1-9]$/.test(e.code) && comboOf(e) === wsMods() + e.code.slice(5) && !(!MAC && typing && e.key.length === 1 && !/\d/.test(e.key)) && spaces.list()[+e.code.slice(5) - 1];
    if (ws) { e.preventDefault(); return switchSpace(ws.id); }

    if (mod && inEditor && (k === 'z' || k === 'y')) { e.preventDefault(); return undoRedo(k === 'y' || e.shiftKey ? 1 : -1); }
    const pane = mod && (k === 'z' || k === 'y') && [el.live2, el.peek].find(h => h.contains(document.activeElement));
    if (pane) { e.preventDefault(); return paneUndo(pane, k === 'y' || e.shiftKey ? 1 : -1); }
    if (peek && mod && e.key === 'Enter') { e.preventDefault(); return closePeek(true); }
    if ((peek || graph.isOpen()) && e.key === ' ' && !typing && !mod) {
      e.preventDefault();
      if (peek) return closePeek();
      const id = graph.hovered();
      return id && openPeek(id);
    }
    if (!el.history.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !typing) { e.preventDefault(); return pickVersion(hs.i + (e.key === 'ArrowDown' ? 1 : -1)); }
    if (document.activeElement === el.list && !e.altKey) {
      if (mod && k === 'a') { e.preventDefault(); return selAct('all'); }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !mod) { e.preventDefault(); return moveCursor(e.key === 'ArrowDown' ? 1 : -1, e.shiftKey); }
      if ((e.key === 'Enter' || e.key === ' ') && !mod && (cursor ?? state.active)) {
        e.preventDefault();
        const id = cursor ?? state.active;
        if (picked.size) { picked.clear(); paintSel(); }
        openNote(id, { focus: e.key === 'Enter', browse: true });
        return e.key === ' ' && el.list.focus();
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && picked.size) { e.preventDefault(); return selAct('trash'); }
      if (!mod && listKey(e)) return e.preventDefault();
    }
    const combo = comboOf(e);
    const act = combo && Object.entries(keymap()).find(([id, c]) => c === combo && id !== 'quick' && id !== 'workspace')?.[0];
    const char = typing && (e.getModifierState?.('AltGraph') || MAC && e.altKey && !mod && (e.key === 'Dead' || e.key.length === 1 && e.key.charCodeAt(0) > 127));
    if (act && !char && !(typing && !/Ctrl|Alt/.test(combo))) { e.preventDefault(); return RUN[act](); }
    if (e.altKey && !mod && /^[1-9]$/.test(e.key) && state.tabs[+e.key - 1]) {
      e.preventDefault();
      return openNote(state.tabs[+e.key - 1]);
    }
    if (e.key === '/' && !typing) { e.preventDefault(); focusSearch(); }
    if (e.key === '?' && !typing && !mod) { e.preventDefault(); return openKeySheet(); }
    if (e.key === 'Escape' && !e.defaultPrevented) {
      if (!el.history.hidden) closeHistory();
      else if (!el.sheet.hidden) closeSheet();
      else if (peek) closePeek();
      else if (graph.isOpen()) graph.close();
      else if (!el.ctx.hidden) closeCtx();
      else if (!el.view.hidden) closeView();
      else if (!el.findbar.hidden) closeFind(false);
      else if (!el.todos.hidden) closeTodos();
      else if (!$('tidy').hidden && el.palette.hidden && el.settings.hidden) closeTidy();
      else if (!$('cal').hidden) closeCalendar();
      else if (!$('keysheet').hidden) closeKeySheet();
      else if (!$('capture').hidden) closeCapture();
      else if (picked.size) selAct('none');
      else if (!el.bubble.hidden) hideBubble();
      else if (!el.palette.hidden) closePalette();
      else if (!el.settings.hidden) closeSettings();
      else if (state.reading) toggleReading(false);
      else if (el.app.classList.contains('focus')) toggleFocus(false);
      else if (isMobile() && state.side) toggleSide(false);
      else if (isMobile() && state.rail) toggleRail(false);
    }
  });
}

export { el };
