import { native, closing, error } from './log.js';
import * as store from './store.js';
import * as ui from './ui.js';

const T = window.__TAURI__;
const $ = id => document.getElementById(id);
const PREF = 'npplus.desktop';
export let quit = null;
export const on = !!T;

const prefs = () => { try { return { tray: true, ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch { return { tray: true }; } };
const setPref = (k, v) => { try { localStorage.setItem(PREF, JSON.stringify({ ...prefs(), [k]: v })); } catch {} };
const save = async () => { ui.commit(); ui.saveSpot(); await store.flush(); };

export const openNoteWindow = id => native('open_note_window', { id }).catch(e => ui.toast('Could not open a window: ' + (e?.message || e), 5000));

const leave = () => { closing(); return native('quit_app'); };
// Before the welcome and lock screens, where nothing is open yet. bind() runs only after them.
export const listenForQuit = () => T?.event.listen('maki-quit', () => quit ? quit() : leave());

export function bind({ onNew, onFiles, solo, beforeQuit }) {
  if (!T) return;
  const w = T.window.getCurrentWindow();
  const mac = /Mac/i.test(navigator.userAgent);
  document.documentElement.classList.add(mac ? 'tauri-mac' : 'tauri-win');
  $('winctl').hidden = mac;
  $('win-min').onclick = () => w.minimize();
  $('win-max').onclick = () => w.toggleMaximize();
  $('win-close').onclick = () => w.close();
  T.webview.getCurrentWebview().setZoom(zoomOf()).catch(() => {});
  if (solo) {
    w.onCloseRequested(save);
    const title = () => { const n = store.notes.get(ui.state.active); w.setTitle(n ? n.title : 'Maki').catch(() => {}); };
    store.on(title);
    return title();
  }
  w.onCloseRequested(async e => {
    await save();
    if (!prefs().tray) { await beforeQuit?.(); return; }
    e.preventDefault();
    await w.hide();
  });
  quit = async () => {
    // Whatever goes wrong here is logged, and the app still closes.
    try { await save(); } catch (e) { error('quit, saving', e); }
    try { await beforeQuit?.(); } catch (e) { error('quit, cleaning up', e); }
    leave();
  };
  T.event.listen('maki-new', () => onNew());
  const take = () => native('take_opened').then(list => list?.length && onFiles(list), () => {});
  T.event.listen('maki-opened', take);
  take();
  let trayAt = 0, trayWas = '';
  const tray = () => {
    clearTimeout(trayAt);
    trayAt = setTimeout(() => {
      const notes = ui.recentNotes().map(n => [n.id, n.title]), j = JSON.stringify(notes);
      if (j !== trayWas) native('set_tray_recent', { notes }).then(() => (trayWas = j), () => {});
    }, 400);
  };
  ui.setRecentHook(tray);
  store.on(type => (type === 'updated' || type === 'deleted' || type === 'purged') && tray());
  tray();
  T.event.listen('maki-open-note', ({ payload }) => store.notes.get(payload) && ui.openNote(payload));
  ui.setKeysHook(registerQuick);
  registerQuick();
  $('desk-nav').hidden = false;
  $('upd-check').hidden = true;
  $('upd-fresh-row').hidden = true;
  $('desk-tray').onclick = () => { setPref('tray', !prefs().tray); paint(); };
  $('desk-autostart').onclick = async () => {
    try { (await T.autostart.isEnabled()) ? await T.autostart.disable() : await T.autostart.enable(); }
    catch (e) { ui.toast('Could not change start-up setting: ' + (e?.message || e), 5000); }
    paint();
  };
  $('desk-quick-edit').onclick = () => ui.openSettings('shortcuts');
  $('desk-default-set').onclick = async () => {
    try {
      await native('set_default_apps');
      ui.toast(mac ? '.md and .txt files now open in Maki' : 'Pick Maki, then “Always” — once for .md, once for .txt', 6000);
    } catch (e) { ui.toast('Could not make Maki the default: ' + (e?.message || e), 6000); }
    paintDefaults();
  };
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const step = /^(Equal|NumpadAdd)$/.test(e.code) ? 1 : /^(Minus|NumpadSubtract)$/.test(e.code) ? -1 : /^(Digit0|Numpad0)$/.test(e.code) ? 0 : null;
    if (step === null) return;
    e.preventDefault();
    e.stopPropagation();
    zoom(step);
  }, true);
  paintZoom();
  $('desk-zoom').oninput = e => ($('desk-zoom-v').textContent = e.target.value + '%');
  $('desk-zoom').onchange = e => zoom((e.target.value / 100 - zoomOf()) * 10);
  $('desk-zoom-reset').onclick = () => zoom(0);
  let wheelAt = 0;
  addEventListener('wheel', e => {
    if (!e.ctrlKey || e.target.closest?.('canvas')) return;
    e.preventDefault();
    if (e.timeStamp - wheelAt > 150) wheelAt = e.timeStamp, zoom(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  T.app.getVersion().then(v => ($('desk-version').textContent = `Version ${v} · install a new build to update.`)).catch(() => {});
  paint();
  requestAnimationFrame(() => requestAnimationFrame(ready));
}

const zoomOf = () => Math.min(2, Math.max(.5, +prefs().zoom || 1));

export function zoom(step) {
  if (!T) return false;
  const z = step ? Math.round(Math.min(2, Math.max(.5, zoomOf() + step * .1)) * 10) / 10 : 1;
  setPref('zoom', z);
  T.webview.getCurrentWebview().setZoom(z).catch(e => ui.toast('Could not change the size: ' + (e?.message || e), 5000));
  ui.toast(`Interface size ${Math.round(z * 100)}%`);
  paintZoom();
  return true;
}

function paintZoom() {
  const p = Math.round(zoomOf() * 100);
  $('desk-zoom').value = p;
  $('desk-zoom-v').textContent = p + '%';
}

async function paintDefaults() {
  const list = await native('default_apps').catch(() => []);
  const note = $('desk-default'), btn = $('desk-default-set');
  if (!list.length) { btn.textContent = 'Choose…'; return; }
  const ours = list.every(d => d.ours);
  btn.textContent = ours ? 'Default' : 'Make default';
  btn.disabled = ours;
  note.textContent = ours ? 'Double-clicking a .md or .txt file opens it here, ready to edit and save back.'
    : list.map(d => `.${d.ext} opens in ${d.ours ? 'Maki' : d.app || 'no app yet'}`).join(' · ');
}

async function paint() {
  paintDefaults();
  $('desk-tray').classList.toggle('off', !prefs().tray);
  try { $('desk-autostart').classList.toggle('off', !(await T.autostart.isEnabled())); } catch {}
}

function registerQuick() {
  const combo = ui.validCombo('quick', ui.keymap().quick) ? ui.keymap().quick : '';
  $('desk-quick').textContent = combo ? `Press ${combo} anywhere to jot a note, even with Maki in the tray.` : 'No shortcut set.';
  native('set_quick_shortcut', { accelerator: combo || null })
    .catch(() => ui.toast(`${combo} is taken by another app — pick another in Settings › Shortcuts`, 6000));
}

export const allowAuthHost = host => T && host ? native('set_auth_host', { host }).catch(e => console.error(e)) : Promise.resolve();

export function googleToken(config) {
  return new Promise((resolve, reject) => {
    let off = () => {};
    const box = $('authwait');
    const done = () => { off(); box.hidden = true; };
    T.event.listen('maki-auth', ({ payload }) => {
      done();
      payload?.idToken ? resolve(payload.idToken) : reject(new Error(payload?.error || 'Sign-in failed.'));
    }).then(u => (off = u));
    allowAuthHost(config?.authDomain).then(() => native('auth_start', { config })).then(url => {
      $('auth-url').value = $('auth-open').href = url;
      box.hidden = false;
    }, e => { done(); reject(new Error(String(e))); });
    $('auth-copy').onclick = () => navigator.clipboard.writeText($('auth-url').value)
      .then(() => ui.toast('Link copied — paste it into any browser'), () => $('auth-url').select());
    $('auth-cancel').onclick = () => {
      native('auth_cancel');
      done();
      reject(Object.assign(new Error('Sign-in cancelled.'), { code: 'auth/cancelled-popup-request' }));
    };
  });
}

let shown = false;
export function ready() {
  if (!T || shown || T.window.getCurrentWindow().label !== 'main') return;
  shown = true;
  native('app_ready').catch(() => {});
}
