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

export const openNoteWindow = id => T.core.invoke('open_note_window', { id }).catch(e => ui.toast('Could not open a window: ' + (e?.message || e), 5000));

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
    const title = () => { const n = store.notes.get(ui.state.active); w.setTitle(n ? n.title : 'Natino').catch(() => {}); };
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
    await save();
    await beforeQuit?.();
    if (pending) try { return await install(pending); } catch (e) { console.error(e); }
    T.core.invoke('quit_app');
  };
  T.event.listen('natino-quit', () => quit());
  T.event.listen('natino-new', () => onNew());
  const take = () => T.core.invoke('take_opened').then(list => list?.length && onFiles(list), () => {});
  T.event.listen('natino-opened', take);
  take();
  let trayAt = 0, trayWas = '';
  const tray = () => {
    clearTimeout(trayAt);
    trayAt = setTimeout(() => {
      const notes = ui.recentNotes().map(n => [n.id, n.title]), j = JSON.stringify(notes);
      if (j !== trayWas) T.core.invoke('set_tray_recent', { notes }).then(() => (trayWas = j), () => {});
    }, 400);
  };
  ui.setRecentHook(tray);
  store.on(type => (type === 'updated' || type === 'deleted' || type === 'purged') && tray());
  tray();
  T.event.listen('natino-open-note', ({ payload }) => store.notes.get(payload) && ui.openNote(payload));
  ui.setKeysHook(registerQuick);
  registerQuick();
  $('desk-nav').hidden = false;
  $('upd-check').hidden = mac;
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
      await T.core.invoke('set_default_apps');
      ui.toast(mac ? '.md and .txt files now open in Natino' : 'Pick Natino, then “Always” — once for .md, once for .txt', 6000);
    } catch (e) { ui.toast('Could not make Natino the default: ' + (e?.message || e), 6000); }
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
  T.app.getVersion().then(v => ($('desk-version').textContent = mac ? `Version ${v} · install a new build to update.` : `Version ${v} · checks for updates each time it starts.`)).catch(() => {});
  paint();
  if (!mac) {
    setTimeout(checkUpdate, 5000);
    setInterval(checkUpdate, 6 * 36e5);
  }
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
  const list = await T.core.invoke('default_apps').catch(() => []);
  const note = $('desk-default'), btn = $('desk-default-set');
  if (!list.length) { btn.textContent = 'Choose…'; return; }
  const ours = list.every(d => d.ours);
  btn.textContent = ours ? 'Default' : 'Make default';
  btn.disabled = ours;
  note.textContent = ours ? 'Double-clicking a .md or .txt file opens it here, ready to edit and save back.'
    : list.map(d => `.${d.ext} opens in ${d.ours ? 'Natino' : d.app || 'no app yet'}`).join(' · ');
}

async function paint() {
  paintDefaults();
  $('desk-tray').classList.toggle('off', !prefs().tray);
  try { $('desk-autostart').classList.toggle('off', !(await T.autostart.isEnabled())); } catch {}
}

function registerQuick() {
  const combo = ui.validCombo('quick', ui.keymap().quick) ? ui.keymap().quick : '';
  $('desk-quick').textContent = combo ? `Press ${combo} anywhere to jot a note, even with Natino in the tray.` : 'No shortcut set.';
  T.core.invoke('set_quick_shortcut', { accelerator: combo || null })
    .catch(() => ui.toast(`${combo} is taken by another app — pick another in Settings › Shortcuts`, 6000));
}

export const allowAuthHost = host => T && host ? T.core.invoke('set_auth_host', { host }).catch(e => console.error(e)) : Promise.resolve();

export function googleToken(config) {
  return new Promise((resolve, reject) => {
    let off = () => {};
    const box = $('authwait');
    const done = () => { off(); box.hidden = true; };
    T.event.listen('natino-auth', ({ payload }) => {
      done();
      payload?.idToken ? resolve(payload.idToken) : reject(new Error(payload?.error || 'Sign-in failed.'));
    }).then(u => (off = u));
    allowAuthHost(config?.authDomain).then(() => T.core.invoke('auth_start', { config })).then(url => {
      $('auth-url').value = $('auth-open').href = url;
      box.hidden = false;
    }, e => { done(); reject(new Error(String(e))); });
    $('auth-copy').onclick = () => navigator.clipboard.writeText($('auth-url').value)
      .then(() => ui.toast('Link copied — paste it into any browser'), () => $('auth-url').select());
    $('auth-cancel').onclick = () => {
      T.core.invoke('auth_cancel');
      done();
      reject(Object.assign(new Error('Sign-in cancelled.'), { code: 'auth/cancelled-popup-request' }));
    };
  });
}

let pending = null, fetching = false;
const SETUP = 'https://github.com/hellohamzainc/natino-releases/releases/latest/download/Natino-setup.exe';

async function install(u) {
  try { return await u.install(); } catch (e) {
    console.error(e);
    pending = null;
    const fresh = await T.updater.check().catch(() => null);
    if (!fresh) throw e;
    await fresh.downloadAndInstall();
  }
}

export async function checkUpdate(manual = false) {
  if (!T) return manual && ui.toast('Updates install in the desktop app');
  if (/Mac/i.test(navigator.userAgent)) return manual && ui.toast('The Mac app doesn’t update itself yet — install a new build');
  if (pending) return manual && offer(pending, true);
  if (fetching) return manual && ui.toast('Already downloading an update…');
  let u;
  try { u = await T.updater.check(); } catch { return manual && ui.toast('Could not check for updates'); }
  if (!u) return manual && ui.toast('Natino is up to date');
  if (manual) ui.toast(`Downloading Natino ${u.version}, it restarts when that’s done…`, 6000);
  fetching = true;
  try { await u.download(); } catch (e) { fetching = false; return manual && ui.toast('Update download failed: ' + (e?.message || e), 6000); }
  fetching = false;
  pending = u;
  offer(u, manual);
}

function offer(u, now) {
  const chip = $('upd-chip'), label = chip.querySelector('span');
  chip.hidden = false;
  chip.title = `Natino ${u.version} is downloaded. Your notes are saved, then it restarts. It also installs when you quit.`;
  chip.onclick = async () => {
    chip.disabled = true;
    label.textContent = 'Restarting…';
    await save();
    try {
      await install(u);
      await T.process.relaunch();
    } catch (e) {
      pending = null;
      chip.hidden = true;
      chip.disabled = false;
      label.textContent = 'Reload to update';
      ui.toast('Update failed: ' + (e?.message || e), 12000, { label: 'Get installer', run: () => window.open(SETUP, '_blank', 'noopener') });
    }
  };
  if (now) return chip.click();
  ui.toast(`Natino ${u.version} is ready`, 20000, { label: 'Reload now', run: () => chip.click() });
}

let shown = false;
export function ready() {
  if (!T || shown || T.window.getCurrentWindow().label !== 'main') return;
  shown = true;
  T.core.invoke('app_ready').catch(() => {});
}
