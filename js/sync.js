import * as store from './store.js';
import * as vault from './crypto.js';
import { merge, common } from './merge.js';
import { pool, join } from './match.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
const CFG_KEY = 'npplus.firebase';
const OFF_KEY = 'npplus.sync-off';
const OWNER = 'npplus.sync-owner';
const REJOIN = 'npplus.rejoin';
const BUILT_IN = {
  apiKey: 'AIzaSyBWm08cRVC3ePv4iiNCYgfQwuT3IRO1qh8',
  authDomain: 'natino-app.firebaseapp.com',
  projectId: 'natino-app',
  storageBucket: 'natino-app.firebasestorage.app',
  messagingSenderId: '441639763257',
  appId: '1:441639763257:web:bcca9efc91dd1e0ee73ce8',
};
const SERVER = 'npplus.server';
const KEYS = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'measurementId'];

let fb = null;
let uid = null;
let user = null;
let unsub = null;
let authUnsub = null;
let run = 0;
let last = 0;
let retry = 0;
let report = () => {};
let onLocked = () => {};
const mine = new Map();
const echo = d => !!mine.get(d.id)?.some(m => m.updated === d.updated && m.body === d.body);
const wrote = rec => mine.set(rec.id, [...(mine.get(rec.id) || []), raw(rec)].slice(-16));
const known = new Map();
const raw = d => ({ updated: d.updated, body: d.body });
const seen = d => { const k = known.get(d.id); return !!k && k.updated === d.updated && k.body === d.body; };
const fits = d => !d || echo(d) || seen(d);
const heard = new Map();
const hear = d => heard.set(d.id, [...(heard.get(d.id) || []), raw(d)].slice(-16));
const stale = d => !!heard.get(d.id)?.some(m => m.body === d.body && (m.updated === d.updated || vault.noteLooksEncrypted(d)));
const unpushed = new Set();
const GRAVES = 'npplus.graves';
const graves = new Map((() => { try { return Object.entries(JSON.parse(localStorage.getItem(GRAVES) || '{}') || {}); } catch { return []; } })());
const SYNCED = 'npplus.synced';
const steps = new Map((() => { try { return Object.entries(JSON.parse(localStorage.getItem(SYNCED) || '{}') || {}); } catch { return []; } })());
let stepsQueued = false;
const saveSteps = () => {
  if (stepsQueued) return;
  stepsQueued = true;
  queueMicrotask(() => { stepsQueued = false; try { localStorage.setItem(SYNCED, JSON.stringify(Object.fromEntries(steps))); } catch {} });
};
const inStep = (id, updated) => { if (steps.get(id) !== updated) steps.set(id, updated), saveSteps(); };
const outOfStep = id => steps.delete(id) && saveSteps();
const HELD = 'npplus.bases';
const held = new Map();
let heldReady = null, heldQueued = false, heldEpoch = 0;
const heldCtx = () => vault.ctx('sync', 'bases', 'record');
function loadHeld() {
  if (vault.isEnabled() && !vault.isUnlocked()) return Promise.resolve();
  return heldReady ||= (async () => {
    try {
      const raw = localStorage.getItem(HELD);
      if (!raw) return;
      const json = vault.isEnabled() ? (vault.isEnvelope(raw) ? await vault.openText(raw, heldCtx()) : null) : raw;
      for (const [id, b] of JSON.parse(json || '[]')) if (!held.has(id) && typeof b?.body === 'string' && Number.isFinite(b.updated)) held.set(id, b);
    } catch {}
  })();
}
function saveHeld() {
  if (heldQueued) return;
  heldQueued = true;
  const epoch = heldEpoch;
  queueMicrotask(async () => {
    heldQueued = false;
    await loadHeld();
    if (epoch !== heldEpoch || (vault.isEnabled() && !vault.isUnlocked())) return;
    let out = held.size ? JSON.stringify([...held]) : null;
    if (out && vault.isEnabled()) { try { out = await vault.sealText(out, heldCtx()); } catch { return; } }
    if (epoch !== heldEpoch) return;
    try { out ? localStorage.setItem(HELD, out) : localStorage.removeItem(HELD); }
    catch { try { localStorage.removeItem(HELD); } catch {} }
  });
}
const hold = (id, base) => { if (held.get(id)?.updated !== base.updated || held.get(id)?.body !== base.body) { held.set(id, base); saveHeld(); } };
const release = id => held.delete(id) && saveHeld();
const saveGraves = () => { try { graves.size ? localStorage.setItem(GRAVES, JSON.stringify(Object.fromEntries(graves))) : localStorage.removeItem(GRAVES); } catch {} };
const CHUNK = 100, BODY = 1e6, BATCH = 5e6;
const big = new Set(), enc = new TextEncoder();
const weigh = s => s.length * 3 < BODY ? s.length * 3 : enc.encode(s).length;
let joining = false;
const arrived = new Set();
let relisten = false;
let beforeBulk = async () => {};
export const setBulkHook = fn => (beforeBulk = fn);
const bases = new Map();
const baseOf = r => {
  const c = store.clean({ ...r, body: r.body ?? '' }) || {};
  return { updated: r.updated, body: r.body, deleted: !!r.deleted, pinned: !!c.pinned, color: c.color ?? null, folder: c.folder || '' };
};
let live = false;
let prefsUnsub = null;
let prefsSource = () => null;
let prefsApply = () => {};
let tokenProvider = null;
let onSwitch = async () => false;
let busy = false;
let lane = Promise.resolve();
const serial = fn => { const r = lane.then(fn); lane = r.catch(() => {}); return r; };
let leader = true, queued = false;
export const leads = () => leader;
const LOCK = 'natino-sync';
const keep = () => new Promise(() => { leader = true; start(); });
const follow = () => enabled() ? report('on', 'Syncing in another tab') : report('off', 'Local only');
const queue = () => {
  if (queued) return;
  queued = true;
  navigator.locks.request(LOCK, () => { queued = false; return keep(); }).catch(err => { queued = false; lost(err); });
};
function lost(err) {
  if (err?.name !== 'AbortError') return console.error(err);
  leader = false;
  stop();
  follow();
  queue();
}
export function lead() {
  if (!navigator.locks) return start();
  leader = false;
  navigator.locks.request(LOCK, { ifAvailable: true }, l => { if (l) return keep(); follow(); queue(); }).catch(lost);
}
export function takeOver() {
  if (!navigator.locks || leader) return;
  navigator.locks.request(LOCK, { steal: true }, keep).catch(lost);
}

export const setPrefs = (source, apply) => { prefsSource = source; prefsApply = apply; };
export const setTokenProvider = fn => (tokenProvider = fn);
export const prefsSyncOn = () => localStorage.getItem('npplus.prefs-sync') !== '0';
export function setPrefsSync(on) {
  localStorage.setItem('npplus.prefs-sync', on ? '1' : '0');
  if (on) pushPrefs();
}

export const setLockedHandler = fn => (onLocked = fn);
let onSession = () => {};
export const setSessionHandler = fn => (onSession = fn);
export const setSwitchHandler = fn => (onSwitch = fn);
export const setOwner = id => localStorage.setItem(OWNER, id);

export const setReporter = fn => (report = fn);
let beforeFirst = async () => {};
export const setFirstSyncHook = fn => (beforeFirst = fn);
export const config = () => {
  try { return JSON.parse(localStorage.getItem(CFG_KEY) || 'null') || BUILT_IN; } catch { return BUILT_IN; }
};
export const builtIn = () => !localStorage.getItem(CFG_KEY);
export const enabled = () => localStorage.getItem(OFF_KEY) !== '1' && !!config();
export const info = () => ({
  enabled: enabled(), signedIn: !!user, guest: !!user?.isAnonymous, at: last, pending: unpushed.size, elsewhere: enabled() && !leader,
  who: user ? (user.isAnonymous ? 'a guest account (this browser only)' : who(user)) : null,
});

const synced = () => {
  last = Date.now();
  const n = [...big].map(id => store.notes.get(id)).find(Boolean);
  n ? report('err', `Too long to sync · “${n.title}”`) : report('on', 'Synced', last);
};
const who = u => u.isAnonymous ? 'a guest account' : u.email || 'account ' + u.uid.slice(0, 6);

export function saveConfig(json) {
  const raw = typeof json === 'string' ? JSON.parse(json) : json;
  const cfg = Object.fromEntries(KEYS.filter(k => typeof raw?.[k] === 'string' && /^[\w.:/-]{1,200}$/.test(raw[k])).map(k => [k, raw[k]]));
  if (!cfg.apiKey || !/^[a-z0-9-]{4,40}$/.test(cfg.projectId || '')) throw new Error('Config needs at least apiKey and projectId');
  if (cfg.authDomain && !/^[a-z0-9-]+\.(firebaseapp\.com|web\.app)$/.test(cfg.authDomain)) throw new Error('authDomain must be a firebaseapp.com or web.app domain');
  localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  localStorage.removeItem(OFF_KEY);
  fb = null;
  return cfg;
}

function stop() {
  run++;
  if (unsub) unsub();
  if (authUnsub) authUnsub();
  if (prefsUnsub) prefsUnsub();
  unsub = authUnsub = prefsUnsub = null;
  uid = user = null;
  live = false;
  bases.clear();
  known.clear();
  mine.clear();
  heard.clear();
  unpushed.clear();
  big.clear();
  clearTimeout(retry);
  onSession(null);
}

export const enable = () => localStorage.removeItem(OFF_KEY);

export function resetConfig() {
  localStorage.removeItem(CFG_KEY);
  localStorage.removeItem(OFF_KEY);
  fb = null;
}

export function disable() {
  stop();
  localStorage.setItem(OFF_KEY, '1');
  fb = null;
  report('off', 'Local only');
}

async function sdk() {
  if (fb) return fb;
  const cfg = config();
  if (!cfg) throw new Error('No Firebase config');
  const [app, auth, fs] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-firestore.js'),
  ]);
  const old = app.getApps()[0];
  if (old && (old.options.apiKey !== cfg.apiKey || old.options.projectId !== cfg.projectId)) await app.deleteApp(old);
  const instance = app.getApps()[0] || app.initializeApp(cfg);
  let db;
  try {
    db = fs.initializeFirestore(instance, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch {
    db = fs.getFirestore(instance);
  }
  fb = { app: app, auth: auth, fs, instance, db, a: auth.getAuth(instance) };
  return fb;
}

// The built-in project changed in build 252. The same person gets a new uid there, which would look like someone else's
// account and offer to remove this device's notes. Forget the old binding once, so they upload on the next sign-in.
function moveServer() {
  if (localStorage.getItem(SERVER) === BUILT_IN.projectId) return;
  if (builtIn() && localStorage.getItem(OWNER)) {
    localStorage.removeItem(OWNER);
    localStorage.removeItem(REJOIN);
    globalThis.indexedDB?.deleteDatabase?.('firestore/[DEFAULT]/natino-4a22a/main');
  }
  localStorage.setItem(SERVER, BUILT_IN.projectId);
}

export async function start() {
  stop();
  moveServer();
  if (!enabled()) return report('off', 'Local only');
  if (!leader) return report('on', 'Syncing in another tab');
  const me = run;
  report('sync', 'Connecting…');
  try {
    const f = await sdk();
    if (me !== run) return;
    authUnsub = f.auth.onAuthStateChanged(f.a, u => {
      if (unsub) unsub();
      if (prefsUnsub) prefsUnsub();
      unsub = prefsUnsub = null;
      if (!u) { user = uid = null; onSession(null); return report('off', 'Not signed in'); }
      const owner = localStorage.getItem(OWNER);
      if (owner && owner !== u.uid) {
        user = uid = null;
        onSession(null);
        report('off', 'Different account — not syncing');
        onSwitch(who(u), u.uid).then(ok => ok || signOut()).catch(err => console.error(err));
        return;
      }
      if (!owner) setOwner(u.uid);
      user = u;
      uid = u.uid;
      report('sync', 'Connecting…');
      const firstKey = 'npplus.first-sync.' + u.uid;
      joining = !localStorage.getItem(firstKey) || localStorage.getItem(REJOIN) === uid;
      arrived.clear();
      (localStorage.getItem(firstKey) ? Promise.resolve() : beforeFirst().then(() => localStorage.setItem(firstKey, '1'), err => console.error(err)))
        .then(() => syncDescriptor())
        .catch(err => console.error(err))
        .then(() => me === run && uid === u.uid && listen());
    });
  } catch (err) {
    report('err', 'Sync error');
    console.error(err);
  }
}

export async function signInGoogle() {
  const f = await sdk();
  if (tokenProvider) return f.auth.signInWithCredential(f.a, f.auth.GoogleAuthProvider.credential(await tokenProvider(config())));
  await f.auth.signInWithPopup(f.a, new f.auth.GoogleAuthProvider());
}

// A zero pending count alone misses oversized notes and an initial offline snapshot.
export async function verifyBrowserCopy() {
  const f = fb, me = run, owner = uid;
  const ready = () => f && owner && owner === f.a.currentUser?.uid && !user?.isAnonymous
    && me === run && owner === uid && leader && live && navigator.onLine
    && !busy && !unpushed.size && !graves.size && !big.size;
  const retry = 'Some changes are not confirmed in your account. Finish syncing before clearing this browser.';
  if (!ready()) throw new Error(retry);
  const [snap, key] = await Promise.all([
    f.fs.getDocsFromServer(col(f)), f.fs.getDocFromServer(vaultDoc(f)),
  ]);
  if (snap.metadata.hasPendingWrites || snap.metadata.fromCache || key.metadata.hasPendingWrites
    || key.metadata.fromCache || key.exists() !== vault.isEnabled()
    || (key.exists() && (!vault.isUnlocked() || vault.compareDescriptor(key.data()) !== 0
      || !(await vault.descriptorTrusted(key.data()))))) throw new Error(retry);
  const remote = new Map(snap.docs.map(d => [d.id, d.data()]));
  const checked = new Map();
  for (const n of store.notes.values()) {
    const row = remote.get(n.id);
    if (!row || row.id !== n.id) throw new Error(retry);
    const copy = vault.isEnabled() ? await vault.decryptNote(row) : row;
    if (copy.updated !== n.updated || differs(n, baseOf(copy))) throw new Error(retry);
    checked.set(n.id, n.updated);
  }
  if (!ready() || [...store.notes.values()].some(n => store.isDirty(n.id) || checked.get(n.id) !== n.updated))
    throw new Error(retry);
}

export async function signOut() {
  const f = await sdk(), previous = uid;
  await f.auth.signOut(f.a);
  if (previous) localStorage.setItem(REJOIN, previous);
  await clearCache();
  start();
}

export async function account() {
  const f = await sdk(), u = f.a.currentUser;
  if (!u) return null;
  const got = p => p.catch(() => null);
  const [v, p, n] = await Promise.all([
    got(f.fs.getDoc(f.fs.doc(f.db, 'users', u.uid, 'meta', 'vault'))),
    got(f.fs.getDoc(f.fs.doc(f.db, 'users', u.uid, 'meta', 'prefs'))),
    got(f.fs.getDocs(f.fs.query(f.fs.collection(f.db, 'users', u.uid, 'notes'), f.fs.limit(1)))),
  ]);
  return { vault: !!v?.exists() && vault.validDescriptor(v.data()), prefs: !!p?.exists(), notes: !!n && !n.empty };
}

export async function signOutBrowser(mark) {
  await verifyBrowserCopy();
  const f = fb;
  await f.auth.signOut(f.a);
  mark();
  stop();
  await f.fs.terminate(f.db);
  await f.fs.clearIndexedDbPersistence(f.db);
}

export async function retryCacheClear() {
  const f = await sdk();
  await f.fs.terminate(f.db);
  await f.fs.clearIndexedDbPersistence(f.db);
}

export async function clearCache() {
  const f = fb;
  if (!f) return;
  stop();
  fb = null;
  await f.fs.terminate(f.db).catch(err => console.error(err));
  await f.fs.clearIndexedDbPersistence(f.db).catch(err => console.error(err));
}

function col(f) {
  return f.fs.collection(f.db, 'users', uid, 'notes');
}

function vaultDoc(f) {
  return f.fs.doc(f.db, 'users', uid, 'meta', 'vault');
}

async function syncDescriptor(again = true) {
  const f = await sdk();
  const snap = await f.fs.getDoc(vaultDoc(f));
  const remote = snap.exists() ? snap.data() : null;
  const here = vault.syncDescriptor();

  if (remote && vault.validDescriptor(remote)) {
    const cmp = vault.compareDescriptor(remote);
    if (cmp < 0) {
      if (await vault.descriptorUsesCurrentKey(remote)) {
        if (await vault.descriptorTrusted(remote)) return vault.installDescriptor(remote, true);
        await vault.reclaim(remote);
        return publish(f, vault.syncDescriptor());
      }
      if (!vault.isEnabled()) return onLocked(() => vault.installDescriptor(remote, false));
      await onLocked(() => vault.setPending(remote));
      return again && syncDescriptor(false);
    }
    if (cmp === 0 && (!here?.sig || remote.sig)) return;
  }
  if (here) await publish(f, here);
}

async function publish(f, here) {
  try {
    await f.fs.setDoc(vaultDoc(f), here);
    if (here.sig) vault.markStrict();
  } catch (err) {
    if (err?.code !== 'permission-denied' || !here.sig) throw err;
    const { sig, ...unsigned } = here;
    await f.fs.setDoc(vaultDoc(f), unsigned);
  }
}

export async function dropVault() {
  if (!uid) return;
  const f = await sdk();
  await f.fs.deleteDoc(vaultDoc(f));
}

export async function reconcileVault() {
  if (!uid) return;
  await syncDescriptor();
}

const prefsDoc = f => f.fs.doc(f.db, 'users', uid, 'meta', 'prefs');

const prefsCtx = () => vault.ctx('sync', 'prefs', 'record');
export async function pushPrefs() {
  const p = prefsSource();
  if (!uid || !p || !prefsSyncOn() || (vault.isEnabled() && !vault.isUnlocked())) return;
  const json = JSON.stringify(p.prefs), f = await sdk();
  let prefs = json;
  if (vault.isEnabled()) { try { prefs = await vault.sealText(json, prefsCtx()); } catch (e) { return console.error(e); } }
  await f.fs.setDoc(prefsDoc(f), { at: p.at, prefs }).catch(err => console.error(err));
}

function listenPrefs(f) {
  prefsUnsub = f.fs.onSnapshot(prefsDoc(f), snap => {
    if (!prefsSyncOn()) return;
    const d = snap.data();
    if (!d) return pushPrefs();
    const text = !vault.isEnvelope(d.prefs) ? Promise.resolve(d.prefs) : vault.isUnlocked() ? vault.openText(d.prefs, prefsCtx()) : null;
    (text || Promise.resolve()).then(t => t && prefsApply(JSON.parse(t), d.at)).catch(err => console.error(err))
      .then(() => d.at < (prefsSource()?.at || 0) && pushPrefs());
  }, err => console.error(err));
}

function listen() {
  if (unsub || !uid) return;
  const me = run;
  sdk().then(f => {
    if (me !== run || unsub) return;
    listenPrefs(f);
    onSession({ fs: f.fs, db: f.db, uid });
    live = false;
    unsub = f.fs.onSnapshot(col(f), { includeMetadataChanges: true }, async snap => {
      let blocked = 0;
      const changes = snap.docChanges(), fresh = !snap.metadata.fromCache && changes.length < 50;
      const touching = changes.filter(ch => store.notes.has(ch.doc.id) && (ch.type === 'removed' || !fits(ch.doc.data()))).length;
      if (touching >= 20) await beforeBulk(touching).catch(err => console.error(err));
      for (const ch of changes) {
        if (ch.type === 'removed') { vanished(ch.doc.id); continue; }
        const data = ch.doc.data();
        if (data && data.id === ch.doc.id) blocked += await take(data, { fresh, cached: !live && snap.metadata.fromCache });
      }
      const was = live;
      live = !snap.metadata.fromCache;
      if (live && !was) {
        if (joining) {
          dedupe();
          if (localStorage.getItem(REJOIN) === uid) localStorage.removeItem(REJOIN);
        }
        joining = false;
        removeRemote([...graves.keys()]);
        return push([...store.notes.values()].filter(n => !(bases.get(n.id)?.updated >= n.updated)));
      }
      if (blocked) report('err', blocked + ' note' + (blocked === 1 ? '' : 's') + ' could not be opened');
      else if (!unpushed.size) synced();
    }, err => {
      report('err', 'Sync error');
      console.error(err);
    });
  });
}

async function take(data, { fresh = false, clash = false, cached = false } = {}) {
  if (seen(data)) return 0;
  if (echo(data)) return known.set(data.id, raw(data)), 0;
  if (!clash && stale(data)) return 0;
  let rec = data;
  if (vault.isEnabled() || vault.noteLooksEncrypted(data)) {
    if (!vault.isUnlocked() || !vault.noteLooksEncrypted(data)) return 1;
    try { rec = await vault.decryptNote(data); } catch { return 1; }
  }
  known.set(rec.id, raw(data));
  hear(data);
  const step = steps.get(rec.id);
  await loadHeld();
  const kept = held.get(rec.id);
  const prev = bases.get(rec.id) ?? (kept && kept.updated === step ? kept : undefined) ?? (step === rec.updated ? baseOf(rec) : undefined);
  const since = prev ? prev.updated : step;
  if (cached && step !== undefined && rec.updated < step) return 0;
  const sealed = vault.isEnabled();
  if (sealed && !clash && prev && rec.updated < prev.updated) return 0;
  bases.set(rec.id, baseOf(rec));
  if (tombstone(rec)) return buried(rec, since, clash), 0;
  const local = store.notes.get(rec.id);
  if (!local && graves.has(rec.id)) {
    if (rec.updated <= graves.get(rec.id)) return 0;
    graves.delete(rec.id);
    saveGraves();
  }
  if (joining && !local) arrived.add(rec.id);
  store.emit('adopting', rec.id);
  if (local && local.updated === rec.updated && local.body === rec.body && !!local.deleted === !!rec.deleted) return inStep(rec.id, rec.updated), release(rec.id), 0;
  const edited = local && (clash || store.isDirty(rec.id) || unpushed.has(rec.id) || (since !== undefined && local.updated > since));
  const behind = local && !edited && !sealed && !cached && rec.updated < local.updated;
  if ((edited || behind) && (clash || !prev || rec.updated !== prev.updated)) {
    resolve(local, rec, prev);
    inStep(rec.id, rec.updated);
    const now = store.notes.get(rec.id);
    now && now.body !== rec.body ? hold(rec.id, baseOf(rec)) : release(rec.id);
    return 0;
  }
  if (edited && prev && prev.updated === steps.get(rec.id)) hold(rec.id, prev);
  if (store.adopt({ ...rec }, { tie: !!local && local.updated === rec.updated })) inStep(rec.id, rec.updated), release(rec.id);
  if (fresh && !rec.deleted) store.emit('remote', rec.id);
  return 0;
}

function dedupe() {
  const mine = store.live().filter(n => !bases.has(n.id)), live = store.live().filter(n => bases.has(n.id));
  const all = pool(live), fresh = pool(live.filter(n => arrived.has(n.id)));
  const swap = (n, to) => {
    store.emit('replaced', { from: n.id, to: to.id });
    tombs.add(n.id);
    store.purge(n.id);
    fresh.drop(to);
  };
  let same = 0, joined = 0, conflicts = 0, last = null;
  const rest = mine.filter(n => { const to = all.exact(n.body, n.folder); if (to) { swap(n, to); same++; } return !to; });
  // An older or newer copy of a note that just came down joins it, instead of going up as a second one.
  for (const n of rest) {
    const to = fresh.similar(n.body, n.folder);
    if (!to) continue;
    store.emit('adopting', n.id);
    store.emit('merging', { mine: store.plain(to), theirs: { ...store.plain(n), id: to.id, updated: n.updated === to.updated ? n.updated + 1 : n.updated } });
    const m = join(to.body, n.body, { mine: `your account · ${when(to.updated)}`, theirs: `${deviceName()} · ${when(n.updated)}` });
    if (m.text !== to.body) { store.update(to.id, { body: m.text }); store.emit('adopted', to); }
    swap(n, to);
    joined++;
    if (m.conflicts) { conflicts += m.conflicts; last = to.id; }
  }
  arrived.clear();
  if (same || joined) store.emit('deduped', { same, joined, conflicts, id: last });
}

function vanished(id) {
  const local = store.notes.get(id);
  bases.delete(id);
  known.delete(id);
  heard.delete(id);
  mine.delete(id);
  if (!local) return;
  if (local.deleted && !store.isDirty(id) && !unpushed.has(id)) return tombs.add(id), store.purge(id);
  push([local]);
}

const tombstone = r => !!r.deleted && r.body === '';
const tombs = new Set();

function buried(rec, since, clash) {
  const local = store.notes.get(rec.id);
  if (graves.delete(rec.id)) saveGraves();
  if (!local) return;
  const edited = !local.deleted && (clash || store.isDirty(rec.id) || unpushed.has(rec.id) || local.updated > (since ?? rec.updated));
  if (edited) return push([local]);
  tombs.add(rec.id);
  store.emit('adopting', rec.id);
  store.purge(rec.id);
}

function resolve(local, rec, prev) {
  const id = local.id, reload = () => store.emit('adopted', store.notes.get(id));
  const past = { past: rec.updated };
  if (rec.deleted) return local.deleted || store.update(id, {}, past);
  const meta = fields(local, rec, prev);
  if (local.deleted) {
    store.restore(id);
    store.update(id, { ...meta, body: rec.body }, past);
    return reload();
  }
  if (rec.body === local.body) {
    store.update(id, meta, past);
    return Object.keys(meta).length && reload();
  }
  const mine = local.body;
  const other = store.clean({ ...rec, body: rec.body ?? '' }) || store.plain(local);
  store.emit('merging', { mine: store.plain(local), theirs: { ...other, updated: rec.updated === local.updated ? rec.updated + 1 : rec.updated } });
  const opts = { mine: `${deviceName()} · ${when(local.updated)}`, theirs: `another device · ${when(rec.updated)}`, first: local.updated <= rec.updated ? 'mine' : 'theirs' };
  let m;
  if (prev && !prev.deleted) m = merge(prev.body, mine, rec.body, opts);
  else if (within(mine, rec.body)) m = { text: rec.body, conflicts: 0 };
  else if (within(rec.body, mine)) m = { text: mine, conflicts: 0 };
  else m = merge(common(mine, rec.body), mine, rec.body, { ...opts, union: false });
  store.update(id, { ...meta, body: m.text }, past);
  reload();
  if (m.text !== mine) store.emit('merged', { id, conflicts: m.conflicts, mine, text: m.text, blind: !prev || prev.deleted });
}

function fields(local, rec, prev) {
  const r = store.clean({ ...rec, body: rec.body ?? '' });
  const patch = {};
  if (!r) return patch;
  const norm = { pinned: v => !!v, color: v => v ?? null, folder: v => v || '' };
  for (const f of ['pinned', 'color', 'folder']) {
    const here = norm[f](local[f]), there = norm[f](r[f]);
    if (here === there) continue;
    const was = prev && !prev.deleted ? norm[f](prev[f]) : undefined;
    if (here === was || (there !== was && rec.updated > local.updated)) patch[f] = there;
  }
  return patch;
}

const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function deviceName() {
  const ua = globalThis.navigator?.userAgent || '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && globalThis.navigator?.maxTouchPoints > 1) ? 'iPad'
    : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux|CrOS/.test(ua) ? 'Linux' : 'A device';
  return globalThis.window?.__TAURI__ ? os + ' app' : os;
}

const differs = (n, b) => n.body !== b.body || !!n.deleted !== b.deleted || !!n.pinned !== b.pinned || (n.color ?? null) !== b.color || (n.folder || '') !== b.folder;

const within = (a, b) => { const need = a.split('\n'); let k = 0; for (const l of b.split('\n')) if (l === need[k]) k++; return k === need.length; };

const commit = (f, pairs) => f.fs.runTransaction(f.db, async tx => {
  const refs = pairs.map(([, r]) => f.fs.doc(col(f), r.id));
  const docs = await Promise.all(refs.map(ref => tx.get(ref).then(s => s.exists() ? s.data() : null)));
  const sent = [], clash = [];
  pairs.forEach((p, k) => fits(docs[k]) ? (tx.set(refs[k], p[1]), sent.push(p)) : clash.push(docs[k]));
  return { sent, clash };
});

const landed = sent => sent.forEach(([p, rec]) => {
  known.set(p.id, raw(rec));
  inStep(p.id, p.updated);
  const now = store.notes.get(p.id);
  now && now.body !== p.body ? hold(p.id, baseOf(p)) : release(p.id);
  bases.set(p.id, baseOf(p));
});

export const now = () => !enabled() ? null : uid ? push() : start();

export async function pushAll() {
  if (!uid) return;
  await push([...store.notes.values()]);
}

export async function push(notes = []) {
  if (!uid) return;
  notes.forEach(n => unpushed.add(n.id));
  if (busy) return;
  if (!unpushed.size) return synced();
  if (!(await vault.canPersist())) return report('err', 'Unlock to sync');
  if (!navigator.onLine) return report('sync', 'Offline · saved on this device');
  if (!live) return report('sync', 'Connecting…');
  if (busy) return;
  busy = true;
  let ok = true;
  const me = run, stuck = new Set();
  report('sync', 'Syncing…');
  try {
    const f = await sdk();
    await serial(async () => {
    const todo = [...unpushed].map(id => store.notes.get(id) || (unpushed.delete(id), null)).filter(Boolean);
    for (let i = 0; i < todo.length;) {
      const pairs = [];
      for (let size = 0; i < todo.length && pairs.length < CHUNK; i++) {
        const n = todo[i];
        if (store.notes.get(n.id) !== n) continue;
        const b = bases.get(n.id);
        if (b && b.updated >= n.updated && differs(n, b)) store.update(n.id, {}, { past: b.updated, silent: true });
        const p = store.plain(n), rec = vault.isEnabled() ? await vault.encryptNote(p) : p;
        if (vault.isEnabled() && vault.noteHoldsPlaintext(rec))
          throw new Error('Refusing to sync a plaintext note from an encrypted vault.');
        const w = weigh(rec.body);
        big.delete(n.id);
        if (w > BODY) { big.add(n.id); unpushed.delete(n.id); continue; }
        if (pairs.length && size + w > BATCH) break;
        size += w;
        wrote(rec);
        pairs.push([p, rec]);
      }
      const { sent, clash } = await commit(f, pairs);
      landed(sent);
      sent.forEach(([p]) => { if (!store.notes.has(p.id) || store.notes.get(p.id).updated === p.updated) unpushed.delete(p.id); });
      if (me !== run) break;
      for (const d of clash) {
        unpushed.delete(d.id);
        // A copy this device can't open leaves the edit here, so it stays waiting instead of counting as synced.
        if (await take(d, { clash: true })) { stuck.add(d.id); unpushed.add(d.id); }
      }
    }
    });
  } catch (err) {
    ok = false;
    report(navigator.onLine ? 'err' : 'sync', navigator.onLine ? 'Sync error · retrying' : 'Offline · saved on this device');
    console.error(err);
    clearTimeout(retry);
    retry = setTimeout(() => { push(); removeRemote([...graves.keys()]); }, 30000);
  }
  busy = false;
  if (!ok) return;
  if (stuck.size && [...unpushed].every(id => stuck.has(id)))
    return report('err', vault.isEnabled() ? stuck.size + ' note' + (stuck.size === 1 ? '' : 's') + ' could not be opened' : 'Not synced · reload to unlock');
  unpushed.size ? push() : synced();
}

export function wire() {
  store.on((type, payload) => {
    if (type === 'cleared') return heldEpoch++, bases.clear(), known.clear(), heard.clear(), held.clear(), heldReady = null, relisten = true;
    if (type === 'loaded') return relisten && uid && live && again();
    if (type === 'purged') outOfStep(payload.id), release(payload.id);
    if (type === 'editing' && !held.has(payload.id) && bases.get(payload.id)?.updated === steps.get(payload.id) && bases.get(payload.id)?.updated !== undefined) hold(payload.id, bases.get(payload.id));
    if (type === 'purged' && !tombs.has(payload.id) && localStorage.getItem(OWNER)) return graves.set(payload.id, bases.get(payload.id)?.updated ?? payload.updated ?? 0), saveGraves();
    if (type !== 'flushed' || !uid) return;
    if (payload.batch.length) push(payload.batch);
    if (payload.removed.length) removeRemote(payload.removed);
  });
  addEventListener('online', () => uid && (push(), removeRemote([...graves.keys()])));
  addEventListener('offline', () => uid && report('sync', 'Offline · saved on this device'));
}

function again() {
  relisten = false;
  if (unsub) unsub();
  if (prefsUnsub) prefsUnsub();
  unsub = prefsUnsub = null;
  live = false;
  listen();
}

async function removeRemote(ids) {
  ids.forEach(id => store.notes.has(id) || unpushed.delete(id));
  ids = ids.filter(id => !tombs.delete(id));
  if (!uid || !live || !ids.length) return;
  const me = run;
  const f = await sdk();
  return serial(() => bury(f, ids, me));
}

async function bury(f, ids, me) {
  for (let i = 0; i < ids.length; i += CHUNK) {
    try {
      const pairs = [];
      for (const id of ids.slice(i, i + CHUNK)) {
        if (store.notes.has(id)) { graves.delete(id); continue; }
        const updated = Math.max(Date.now(), (bases.get(id)?.updated ?? 0) + 1, (graves.get(id) ?? 0) + 1);
        const n = store.plain({ id, body: '', created: updated, updated, deleted: true });
        const rec = vault.isEnabled() ? await vault.encryptNote(n) : n;
        wrote(rec);
        pairs.push([n, rec]);
      }
      const { sent, clash } = await commit(f, pairs);
      landed(sent);
      sent.forEach(([n]) => graves.delete(n.id));
      if (me !== run) return saveGraves();
      for (const d of clash) {
        graves.delete(d.id);
        await take(d);
        if (store.notes.has(d.id)) store.emit('revived', d.id);
      }
      saveGraves();
    } catch (err) { console.error(err); }
  }
}
