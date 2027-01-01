import * as ui from './ui.js';
import * as store from './store.js';
import { BUILD } from './build.js';

const $ = id => document.getElementById(id);
const CACHE = 'natino-app';
let busy = false, ready = false;

async function restart() {
  try { ui.commit(); ui.saveSpot(); await store.flush(); } catch (e) { console.error(e); }
  location.reload();
}

export function downloaded() {
  ready = true;
  if (busy) return;
  const chip = $('upd-chip');
  chip.hidden = false;
  chip.setAttribute('aria-label', 'Reload to update');
  chip.title = 'A new version is downloaded. Your notes are saved, then Natino reloads.';
  chip.onclick = restart;
  ui.toast('A new version of Natino is ready', 20000, { label: 'Reload now', run: restart });
}

const ask = (worker, full) => new Promise(done => {
  const { port1, port2 } = new MessageChannel();
  let t = setTimeout(() => done('silent'), 4000);
  port1.onmessage = e => {
    clearTimeout(t);
    if (e.data === 'working') t = setTimeout(() => done('failed'), 90000);
    else done(e.data);
  };
  worker.postMessage({ type: 'check', full }, [port2]);
});

const settled = worker => new Promise(done => {
  const look = () => ['activated', 'redundant'].includes(worker.state) && done(worker.state === 'activated');
  worker.addEventListener('statechange', look);
  setTimeout(() => done(false), 60000);
  look();
});

const buildIn = async res => +/BUILD = (\d+)/.exec(await res?.text() || '')?.[1] || 0;
const onServer = async () => buildIn(await fetch('./js/build.js?at=' + Date.now(), { cache: 'no-store' }));

async function fetchNew(full) {
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => null);
  if (!reg) {
    const n = await onServer();
    return !n ? 'failed' : full || n !== BUILD ? 'updated' : 'same';
  }
  await reg.update();
  const next = reg.installing || reg.waiting;
  if (next && !await settled(next)) return 'failed';
  const said = reg.active ? await ask(reg.active, full) : 'silent';
  if (said === 'silent') return full ? startOver() : 'failed';
  if (said !== 'same') return said;
  const held = await buildIn(await (await caches.open(CACHE)).match('./js/build.js'));
  return ready || next || (held && held !== BUILD) ? 'updated' : 'same';
}

async function startOver() {
  if (!await onServer()) return 'failed';
  const urls = (await (await caches.open(CACHE)).keys()).map(r => r.url);
  for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  await caches.delete(CACHE);
  await Promise.allSettled(urls.map(u => fetch(u, { cache: 'reload' })));
  return 'updated';
}

export async function update(full = false) {
  if (busy) return;
  busy = true;
  const b = $(full ? 'upd-fresh' : 'upd-check'), was = b.textContent;
  $('upd-check').disabled = $('upd-fresh').disabled = true;
  b.textContent = full ? 'Downloading…' : 'Checking…';
  ui.toast(full ? 'Downloading Natino again…' : 'Checking for updates…', 4000);
  let got = 'failed';
  try { got = await fetchNew(full); } catch (e) { console.error(e); }
  if (got === 'updated') {
    b.textContent = 'Reloading…';
    return restart();
  }
  busy = false;
  $('upd-check').disabled = $('upd-fresh').disabled = false;
  b.textContent = was;
  if (got === 'same') ui.toast(`Natino is up to date (build ${BUILD})`, 3000);
  else if (full) ui.toast('Could not download Natino. Nothing was changed; check your connection and try again.', 6000);
  else ui.toast('Could not check for updates. Check your connection and try again.', 6000);
}
