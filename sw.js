const CACHE = 'maki-app';
const SHARED = 'maki-shared';
const ASSETS = [
  './', './index.html', './css/app.css', './css/basecoat.css', './css/fonts.css', './manifest.webmanifest', './icons/icon.svg',
  './js/log.js', './js/main.js', './js/browser-session.js', './js/ui.js', './js/store.js', './js/spaces.js', './js/search.js', './js/tidy.js', './js/md.js', './js/idb.js', './js/sync.js', './js/merge.js', './js/match.js', './js/live.js', './js/format.js', './js/crypto.js', './js/desktop.js', './js/quick.js', './js/graph.js', './js/history.js', './js/files.js', './js/mirror.js', './js/claude-folder.js', './js/claude-read.js', './js/attach.js', './js/peer.js', './js/pick.js', './js/icons.js', './js/paste.js', './js/remind.js', './js/reminders.js', './js/build.js', './js/update.js', './js/theme.js', './quick.html',
];

const fresh = u => new Request(u, { cache: 'no-cache' });
const FONT = /\/fonts\/.*\.woff2$/;
const prune = async c => {
  const css = await (await c.match('./css/fonts.css'))?.text();
  if (css) await Promise.all((await c.keys()).filter(r => FONT.test(r.url) && !css.includes(r.url.split('/').pop())).map(r => c.delete(r)));
};
const DEV = ['localhost', '127.0.0.1'].includes(location.hostname);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    const got = await Promise.all(ASSETS.map(async u => [u, await fetch(fresh(u))]));
    if (got.some(([, r]) => !r.ok)) throw new Error('precache failed');
    await Promise.all(got.map(([u, r]) => c.put(u, plain(r))));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks =>
    Promise.all(ks.filter(k => k !== CACHE && k !== SHARED).map(k => caches.delete(k)))).then(() => caches.open(CACHE)).then(prune).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share')) return e.respondWith(share(req));
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (DEV) return e.respondWith(network(req));
  const home = req.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname);
  if (req.mode === 'navigate') e.waitUntil(refresh());
  e.respondWith(caches.open(CACHE).then(async c => (await c.match(home ? './' : req)) || network(req)));
});

const plain = r => r.redirected ? new Response(r.body, { status: r.status, statusText: r.statusText, headers: r.headers }) : r;

async function network(req) {
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') {
      const copy = plain(res.clone());
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  } catch (err) {
    const hit = await caches.match(req) || (req.mode === 'navigate' && await caches.match('./'));
    if (hit) return hit;
    throw err;
  }
}

let refreshing = null;
function refresh() {
  return refreshing ||= new Promise(r => setTimeout(r, 3000)).then(() => pull()).finally(() => (refreshing = null));
}

async function pull(full = false) {
  try {
    const c = await caches.open(CACHE);
    const get = u => fetch(full ? new Request(u, { cache: 'reload' }) : fresh(u));
    const must = new Set(ASSETS.map(u => new URL(u, location).href)), all = await Promise.all([...new Set([...must, ...(await c.keys()).map(r => r.url).filter(u => full || !FONT.test(u))])].map(async u => [u, await get(u)]));
    const dropped = all.filter(([u, r]) => r.status === 404 && !must.has(u)).map(([u]) => u), got = all.filter(([u]) => !dropped.includes(u));
    if (got.some(([, r]) => !r.ok)) return 'failed';
    let changed = false;
    for (const [u, r] of got) {
      const old = await c.match(u);
      if (!old || await old.text() !== await r.clone().text()) { changed = true; break; }
    }
    if (!changed && !full) return 'same';
    await Promise.all([...got.map(([u, r]) => c.put(u, plain(r))), ...dropped.map(u => c.delete(u))]);
    await prune(c);
    if (changed) for (const w of await self.clients.matchAll({ type: 'window' })) w.postMessage({ type: 'updated' });
    return 'updated';
  } catch { return 'failed'; }
}

self.addEventListener('message', e => {
  const port = e.ports[0];
  if (e.data?.type !== 'check' || !port) return;
  port.postMessage('working');
  e.waitUntil(Promise.resolve(refreshing).then(() => pull(e.data.full === true)).then(r => port.postMessage(r)));
});

// Any site can POST a form here (a service worker can't tell that from the share sheet), so what's parked is
// capped, and main.js only ever offers it in quick capture; nothing becomes a note until the user saves it.
const SHARE_CAP = { title: 500, text: 100000, url: 4000 }, SHARE_MAX = 20;
async function share(req) {
  try {
    const f = await req.formData(), item = { at: Date.now() };
    for (const [k, n] of Object.entries(SHARE_CAP)) { const v = f.get(k); item[k] = typeof v === 'string' ? v.slice(0, n) : ''; }
    const c = await caches.open(SHARED);
    if ((item.title || item.text || item.url) && (await c.keys()).length < SHARE_MAX)
      await c.put('./shared/' + item.at, new Response(JSON.stringify(item)));
  } catch {}
  return Response.redirect('./', 303);
}

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data?.id;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(w => new URL(w.url).pathname.startsWith(new URL(self.registration.scope).pathname));
    if (c) return c.focus().then(w => id && w.postMessage({ type: 'open-note', id }));
    return self.clients.openWindow('./');
  }));
});
