// Error log. Catches failures from the page, the Mac side and refused native calls, and keeps them on this device:
// the last entries in localStorage (`npplus.log`) for Settings › About, and in the desktop app also in real log files.
// Nothing is sent anywhere. Note text, titles, file names, passphrases, keys and addresses never get in: see scrub().
import { BUILD } from './build.js';

const KEY = 'npplus.log', OPEN = 'npplus.log-open';
const MAX = 300, BYTES = 200000, CRUMBS = 25, BURST = 40;
const T = () => globalThis.window?.__TAURI__;
const sid = Math.random().toString(36).slice(2, 8), born = Date.now();
const crumbs = [], waiting = [];
let started = false, timer = 0, burst = 0, burstAt = 0, skipped = 0;
let context = () => ({}), alarm = () => {};
export const setContext = fn => (context = fn);
export const setAlarm = fn => (alarm = fn);

const CODEISH = /^[\w$.:#/@-]{1,40}$/;
export function scrub(v, max = 600) {
  return String(v ?? '').slice(0, 20000)
    .replace(/\b(MAKI|NATINO)-R1[-A-Z0-9]*/gi, '<recovery code>')
    .replace(/np[123]:[\w+/=:]+/g, '<encrypted>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
    .replace(/(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)[^/\\\s:]+/gi, '~')
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/g, '$1')
    .replace(/[^/\\\n"“”'`]*\.(md|markdown|mdown|txt)\b/gi, '<file>.$1')
    .replace(/“[^”]*”/g, '“…”')
    .replace(/"([^"\n]*)"|'([^'\n]*)'|`([^`\n]*)`/g, (m, a, b, c) => CODEISH.test(a ?? b ?? c) ? m : m[0] + '…' + m[0])
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{24,}/g, m => m.slice(0, 6) + '…')
    .slice(0, max);
}
// JSON errors quote the text they failed on, so their message is cut before it.
const message = e => {
  const s = String(e?.message ?? e ?? '');
  return scrub(/JSON/.test(s) ? s.replace(/["'`“][\s\S]*["'`”]/, '…') : s);
};
const stackOf = e => typeof e?.stack !== 'string' ? '' : e.stack.split('\n').map(l => l.trim())
  .filter(l => /^at |@|:\d+:\d+/.test(l)).slice(0, 25)
  .map(l => scrub(l.replace(/(?:https?|tauri):\/\/[^/]*?(?:localhost|127\.0\.0\.1)(?::\d+)?\//g, ''), 200)).join('\n');

// What happened just before: commands, clicked controls by id, native calls. Never typed text.
export function crumb(what) {
  const s = scrub(what, 80), last = crumbs.at(-1);
  if (last?.s === s) { last.n++; last.t = Date.now(); return; }
  crumbs.push({ t: Date.now(), s, n: 1 });
  if (crumbs.length > CRUMBS) crumbs.shift();
}

const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
function save(list) {
  list = list.slice(-MAX);
  for (;;) {
    const s = JSON.stringify(list);
    if (s.length <= BYTES) try { return localStorage.setItem(KEY, s); } catch {}
    if (list.length < 2) { try { localStorage.removeItem(KEY); } catch {} return; }
    list = list.slice(Math.ceil(list.length / 2));
  }
}
function flush() {
  clearTimeout(timer);
  timer = 0;
  if (!waiting.length) return;
  const fresh = waiting.splice(0);
  save([...read(), ...fresh]);
  T()?.core.invoke('log_write', { text: fresh.map(format).join('') }).catch(() => {});
}

function add(level, where, err, extra = {}) {
  try {
    const now = Date.now();
    if (now - burstAt > 10000) { burstAt = now; burst = 0; }
    const msg = message(err), last = waiting.at(-1);
    if (last && last.level === level && last.where === where && last.msg === msg) { last.times++; last.until = now; return; }
    if (++burst > BURST) { skipped++; return; }
    let state = {};
    try { state = context(); } catch {}
    const entry = { at: now, level, where, name: scrub(err?.name || '', 60), code: scrub(err?.code ?? '', 80), msg, stack: stackOf(err), times: 1,
      build: BUILD, sid, up: Math.round((now - born) / 1000), before: crumbs.slice(-12).map(c => `${((c.t - now) / 1000).toFixed(1)}s ${c.s}${c.n > 1 ? ' ×' + c.n : ''}`),
      state: { online: globalThis.navigator?.onLine, visible: globalThis.document?.visibilityState, ...state, ...extra } };
    if (err?.cause) entry.cause = message(err.cause);
    if (skipped) { entry.state.dropped = skipped; skipped = 0; }
    waiting.push(entry);
    if (waiting.length > 100) waiting.shift();
    if (started && !timer) timer = setTimeout(flush, 250);
    if (started && level === 'ERROR') alarm(entry);
  } catch {}
}
export const error = (where, err, extra) => add('ERROR', where, err, extra);
export const warn = (where, err, extra) => add('WARN', where, err, extra);
export const info = (where, msg, extra) => add('INFO', where, msg, extra);

// Answers the app expects and handles: a cancelled picker, a file somebody else changed, an idle connection.
const EXPECTED = /^(Cancelled|changed|exists|no folder chosen)$/;
// Every native call goes through here, so a refused one is on record even where the caller shrugs it off.
export async function native(name, args, options) {
  if (name !== 'claude_folder' || !/^(receive|scan|read)$/.test(args?.action)) crumb('call ' + name + (args?.action ? ' ' + args.action : ''));
  try { return await T().core.invoke(name, args, options); }
  catch (e) {
    if (!EXPECTED.test(String(e?.message ?? e))) warn('native ' + name + (args?.action ? ' ' + args.action : ''), e);
    throw e;
  }
}

export function format(e) {
  const pad = s => String(s).split('\n').map(l => '      ' + l).join('\n');
  return `${new Date(e.at).toISOString()} ${e.level} [${e.where}] ${e.name && e.name !== 'Error' ? e.name + ': ' : ''}${e.code ? `(${e.code}) ` : ''}${e.msg}${e.times > 1 ? `  ×${e.times}` : ''}\n`
    + `    build ${e.build} · session ${e.sid} · ${e.up}s after start\n`
    + (e.cause ? `    cause: ${e.cause}\n` : '') + (e.stack ? `    where:\n${pad(e.stack)}\n` : '')
    + (e.before?.length ? `    just before:\n${pad(e.before.join('\n'))}\n` : '')
    + `    state: ${Object.entries(e.state || {}).map(([k, v]) => `${k}=${v}`).join(' ')}\n`;
}

export const entries = () => { flush(); return read(); };
export async function report() {
  const n = globalThis.navigator || {}, s = await n.storage?.estimate?.().catch(() => null), list = entries();
  const files = T() ? await T().core.invoke('log_read').catch(() => '') : '';
  const count = l => list.filter(e => e.level === l).length;
  let state = {};
  try { state = context(); } catch {}
  return ['Maki error log', `made ${new Date().toISOString()} · build ${BUILD} · ${T() ? 'desktop app' : 'browser'}${await T()?.app.getVersion().then(v => ' ' + v, () => '') ?? ''}`,
    `system: ${n.userAgent} · ${n.language} · ${globalThis.innerWidth}×${globalThis.innerHeight} @${globalThis.devicePixelRatio}`,
    s ? `storage: ${(s.usage / 1e6).toFixed(1)} MB used of ${(s.quota / 1e6).toFixed(0)} MB` : 'storage: unknown',
    `now: ${Object.entries(state).map(([k, v]) => `${k}=${v}`).join(' ')}`, `kept here: ${count('ERROR')} errors, ${count('WARN')} warnings, ${count('INFO')} notes`,
    'Note text, titles, file names and keys are left out on purpose.', '', '=== Latest first ===', '',
    ...list.reverse().map(format), ...files ? ['', '=== Log files, oldest first ===', '', files] : []].join('\n');
}
export async function clear() {
  waiting.length = 0;
  try { localStorage.removeItem(KEY); } catch {}
  await T()?.core.invoke('log_clear');
}
// A normal end. Without it the next start reports that the last session stopped on its own.
export const closing = () => { flush(); try { if (localStorage.getItem(OPEN) === sid) localStorage.removeItem(OPEN); } catch {} };

export function start() {
  if (started) return;
  started = true;
  // Capture phase: a script, style or picture that fails to load does not bubble.
  addEventListener('error', e => {
    const el = e.target;
    if (el && el !== globalThis.window && el.tagName) {
      // Remote pictures in notes fail all the time, and their address is the user's business.
      if (/^(SCRIPT|LINK)$/.test(el.tagName)) error('load', new Error(`${el.tagName.toLowerCase()} did not load: ${new URL(el.src || el.href, location.href).pathname}`));
      return;
    }
    if (/ResizeObserver loop/.test(e.message)) return;
    error('page', e.error || new Error(e.message), { at: scrub(`${(e.filename || '').split('/').slice(-2).join('/')}:${e.lineno}:${e.colno}`) });
  }, true);
  addEventListener('unhandledrejection', e => error('promise', e.reason));
  document.addEventListener('securitypolicyviolation', e => warn('blocked', new Error(`${e.effectiveDirective} ${e.blockedURI.split(/[?#]/)[0].split('/').slice(0, 3).join('/')}`)));
  for (const [name, add] of [['error', error], ['warn', warn]]) {
    const was = console[name].bind(console);
    console[name] = (...a) => {
      was(...a);
      const e = a.find(x => x instanceof Error), text = a.filter(x => typeof x === 'string').join(' ');
      add('console', e ? { message: [text, e.message].filter(Boolean).join(' · '), stack: e.stack, name: e.name, code: e.code } : new Error(text || a.map(x => x?.code || x?.name || typeof x).join(' ')));
    };
  }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('button, a, [data-run], input, [id]');
    if (b) crumb('click ' + (b.dataset.run || (b.id ? '#' + b.id : b.tagName.toLowerCase() + '.' + (b.classList[0] || '-'))));
  }, true);
  addEventListener('online', () => crumb('online'));
  addEventListener('offline', () => crumb('offline'));
  document.addEventListener('visibilitychange', () => { crumb('window ' + document.visibilityState); beat = Date.now(); if (document.hidden) flush(); });
  addEventListener('pagehide', closing);
  // A late tick while the window is in view means the screen was frozen. Over a minute is the computer sleeping.
  let beat = Date.now();
  setInterval(() => {
    const late = Date.now() - beat - 1000;
    beat = Date.now();
    if (document.visibilityState === 'visible' && late > 2500 && late < 60000) warn('freeze', new Error(`The screen did not respond for ${(late / 1000).toFixed(1)}s`));
  }, 1000);
  // Only the main desktop window: browser tabs and note windows share one storage and close in any order.
  if (T() && T().window?.getCurrentWindow().label === 'main') try {
    if (localStorage.getItem(OPEN)) warn('start', new Error('The last session did not close normally: a crash, a forced quit or a restart of the computer'));
    localStorage.setItem(OPEN, sid);
  } catch {}
  if (waiting.length) timer = setTimeout(flush, 250);
}
if (globalThis.document?.querySelector && globalThis.location) start();
