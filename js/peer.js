import * as store from './store.js';
import * as vault from './crypto.js';
import * as attach from './attach.js';

const KEY = 'npplus.p2p';
const DEVICE = 'npplus.device';
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const BEAT = 2 * 60e3;
const FRESH = 5 * 60e3;
const IDLE = 3 * 60e3;
const REDIAL = 60e3;
const PART = 16 * 1024;
const DEV = /^[a-z0-9]{12,40}$/;
const NONCE = /^[a-f0-9]{32}$/;
const SIGNAL_TTL = 5 * 60e3;
const QUEUE = 8;
const POKE = 15e3;
const STALL = 45e3;

const me = (() => {
  let id = localStorage.getItem(DEVICE);
  if (!DEV.test(id || '')) {
    id = [...crypto.getRandomValues(new Uint8Array(10))].map(b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(DEVICE, id); } catch {}
  }
  return id;
})();
const NAME = (() => {
  const ua = navigator.userAgent;
  const os = /Mac/.test(ua) ? (/iPhone|iPad/.test(ua) ? 'iPhone' : 'Mac') : /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : 'Device';
  return os + (window.__TAURI__ ? ' app' : ' browser');
})();

let ses = null;
let unsubs = [];
let beat = 0;
let poke = 0;
let scanTimer = 0;
const peers = new Map();
const conns = new Map();
const dialed = new Map();
const want = new Set();
const inflight = new Map();
const seen = new Map();
const unreach = new Map();
const why = new Map();
const badKey = new Map();
const sending = new Map();
let paint = () => {};
let refused = false;

export const enabled = () => localStorage.getItem(KEY) === '1';
export const device = () => me;
export const setPainter = fn => (paint = fn);
const locked = () => vault.isEnabled() && !vault.isUnlocked();
const live = () => enabled() && !!ses && !locked();
const oops = err => { console.error(err); if (err?.code === 'permission-denied' && !refused) { refused = true; repaint(); } };
const fresh = () => [...peers.entries()].filter(([, p]) => Date.now() - p.at < FRESH);
const opened = () => [...conns.values()].filter(c => c.dc?.readyState === 'open');
const nameOf = dev => peers.get(dev)?.name || 'your other device';
const recent = (m, dev) => Date.now() - (m.get(dev) || 0) < 3 * REDIAL;
const ago = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60e3)); return m < 60 ? `${m}m ago` : m < 2880 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };

const MAC_FIX = 'System Settings › Privacy & Security › Local Network';
const mac = dev => /Mac|iPhone/.test(NAME + ' ' + nameOf(dev));
const hint = dev => ({
  silent: 'No reply · is Natino there locked, or the computer asleep?',
  lan: mac(dev) ? 'Mac: turn on Local Network in Privacy & Security settings' : 'Same network, but the router won’t link them directly',
  nat: 'No direct route between these networks',
})[why.get(dev)] || '';

export function summary() {
  if (!enabled()) return null;
  if (!ses) return 'Waiting for sync sign-in';
  if (locked()) return 'Paused while locked';
  if (refused) return 'Firebase refused the device list: deploy firestore.rules (it needs the peers and signal rules)';
  const n = fresh().length, c = opened().length;
  const bits = [n ? `${n} other device${n === 1 ? '' : 's'} online` : 'No other device online: turn this on there too and keep Natino open on both'];
  if (c) bits.push(`connected to ${c}`);
  if (want.size) bits.push(`${want.size} file${want.size === 1 ? '' : 's'} to fetch`);
  const far = fresh().map(([dev]) => dev).filter(dev => !conns.get(dev)?.opened && recent(unreach, dev));
  const lan = far.find(dev => why.get(dev) === 'lan' && mac(dev));
  if (lan) bits.push(`can’t reach ${nameOf(lan)} on this network: on each Mac, turn on Natino and your browser in ${MAC_FIX}, then restart them`);
  else if (far.length) bits.push(`can’t reach ${far.map(nameOf).join(', ')}`);
  return bits.join(' · ');
}

export function setEnabled(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {}
  on ? start() : stop(true);
  repaint();
}

export function setSession(s) {
  if (s && ses && s.uid === ses.uid && s.db === ses.db) return;
  stop(false);
  ses = s;
  start();
}

export function start() {
  stop(false);
  if (!live()) return repaint();
  const { fs, db, uid } = ses;
  const col = name => fs.collection(db, 'users', uid, name);
  refused = false;
  const heartbeat = () => fs.setDoc(fs.doc(db, 'users', uid, 'peers', me), { at: Date.now(), name: NAME }).catch(oops);
  heartbeat();
  beat = setInterval(() => { heartbeat(); if (want.size) ask([...want].filter(id => !inflight.has(id))); }, BEAT);
  poke = setInterval(() => {
    if (!want.size) return;
    for (const c of opened()) if (c.rx && Date.now() - c.rx.at > STALL) { dialed.delete(c.dev); drop(c.dev); }
    dial();
    pump();
    repaint();
  }, POKE);
  unsubs.push(fs.onSnapshot(col('peers'), snap => {
    peers.clear();
    snap.forEach(d => { const p = d.data(); if (d.id !== me && DEV.test(d.id) && typeof p?.at === 'number') peers.set(d.id, { at: p.at, name: String(p.name || '').slice(0, 40) }); });
    dial();
    repaint();
  }, oops));
  unsubs.push(fs.onSnapshot(fs.query(col('signal'), fs.where('to', '==', me)), snap => {
    for (const ch of snap.docChanges()) if (ch.type === 'added') signal(ch.doc).catch(oops);
  }, oops));
  fs.getDocs(fs.query(col('signal'), fs.where('from', '==', me)))
    .then(snap => snap.forEach(d => fs.deleteDoc(d.ref).catch(() => {}))).catch(() => {});
  unsubs.push(store.on(type => {
    if (type !== 'editing' && type !== 'flushed') { clearTimeout(scanTimer); scanTimer = setTimeout(scan, 2000); }
  }));
  scan();
}

export function stop(goodbye = true) {
  unsubs.forEach(u => u());
  unsubs = [];
  clearInterval(beat);
  clearInterval(poke);
  clearTimeout(scanTimer);
  if (goodbye && ses) ses.fs.deleteDoc(ses.fs.doc(ses.db, 'users', ses.uid, 'peers', me)).catch(() => {});
  [...conns.keys()].forEach(drop);
  peers.clear();
  dialed.clear();
  inflight.clear();
  sending.clear();
  repaint();
}


async function scan() {
  if (!live()) return;
  const ids = new Set();
  for (const n of store.notes.values()) for (const id of attach.refs(n.body)) ids.add(id);
  const fresh = [];
  for (const id of ids) if (!want.has(id) && !(await attach.have(id))) { want.add(id); fresh.push(id); }
  if (fresh.length) ask(fresh);
  repaint();
}

export function request(id) {
  if (!enabled()) return attach.setStatus(id, { s: 'off' });
  if (!ses) return attach.setStatus(id, { s: 'nosync' });
  if (!want.has(id)) { want.add(id); ask([id]); }
  repaint();
}

export function added(id) {
  for (const c of opened()) send(c, { t: 'have', ids: [id] });
}

function ask(ids) {
  for (const c of opened()) send(c, { t: 'has', ids });
  dial();
}

function where(id) {
  const list = [...peers].sort((a, b) => b[1].at - a[1].at).slice(0, 2).map(([dev, p]) => {
    const c = conns.get(dev), on = Date.now() - p.at < FRESH;
    const tag = c?.has.has(id) ? ' · has it' : c?.no.has(id) ? ' · not there' : '';
    return `${p.name || 'Device'} ${on ? 'online' : 'offline, seen ' + ago(p.at)}${tag}`;
  });
  return list.length ? list.join('|') : 'No other device has device sync turned on';
}

function statusFor(id) {
  if (!enabled()) return { s: 'off' };
  if (!ses) return { s: 'nosync' };
  if (locked()) return { s: 'locked' };
  const sub = where(id), st = attach.statusOf(id);
  if (inflight.has(id)) return { ...st?.s === 'transfer' ? st : { s: 'transfer', pct: 0, from: nameOf(inflight.get(id)) }, sub };
  const holder = opened().find(c => c.has.has(id));
  if (holder) return { s: 'queued', from: nameOf(holder.dev), sub };
  const on = fresh().map(([dev]) => dev), open = new Map(opened().map(c => [c.dev, c]));
  if (!on.length) return { s: 'waiting', sub };
  if (on.every(dev => open.get(dev)?.no.has(id))) return { s: 'absent', from: on.map(nameOf).join(', '), sub };
  const key = on.find(dev => !open.has(dev) && recent(badKey, dev));
  if (key) return { s: 'key', from: nameOf(key), sub };
  const trying = on.find(dev => conns.has(dev) && !open.has(dev));
  if (trying) return { s: 'connecting', from: nameOf(trying), sub };
  const far = on.find(dev => !open.has(dev) && recent(unreach, dev));
  if (far) return { s: 'unreachable', from: nameOf(far), why: why.get(far), sub: [hint(far), sub].filter(Boolean).join('|') };
  return { s: 'looking', sub };
}

function repaint() {
  for (const id of want) attach.setStatus(id, statusFor(id));
  paint();
}

export function transfers() {
  if (!live()) return [];
  return [
    ...[...sending].map(([id, s]) => ({ id, out: true, to: nameOf(s.dev), pct: s.pct })),
    ...[...want].map(id => ({ id, st: attach.statusOf(id) || statusFor(id) })),
  ];
}


function dial() {
  if (!live() || !want.size) return;
  for (const [dev] of fresh()) {
    if (conns.has(dev) || Date.now() - (dialed.get(dev) || 0) < REDIAL) continue;
    dialed.set(dev, Date.now());
    connect(dev).catch(err => { oops(err); if (!conns.get(dev)?.dc || conns.get(dev).dc.readyState !== 'open') drop(dev); });
  }
}

function conn(dev, initiator) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const c = { dev, pc, initiator, dc: null, has: new Set(), no: new Set(), rx: null, out: Promise.resolve(), queued: 0, idle: 0, nonce: null, opened: false, heard: !initiator, ours: new Set(), theirs: new Set() };
  c.timer = setTimeout(() => conns.get(dev) === c && c.dc?.readyState !== 'open' && drop(dev), 30e3);
  pc.onconnectionstatechange = () => ['failed', 'closed'].includes(pc.connectionState) && conns.get(dev) === c && drop(dev);
  conns.set(dev, c);
  return c;
}

async function connect(dev) {
  const c = conn(dev, true);
  wire(c, c.pc.createDataChannel('att', { ordered: true }));
  await c.pc.setLocalDescription(await c.pc.createOffer());
  await gathered(c.pc);
  c.ours = outside(c.pc.localDescription.sdp);
  c.nonce = nonce();
  if (conns.get(dev) === c) await post(dev, 'offer', c.pc.localDescription, { n: c.nonce });
}

const gathered = pc => pc.iceGatheringState === 'complete' ? null : new Promise(res => {
  const t = setTimeout(res, 4000);
  pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && (clearTimeout(t), res()));
});

const outside = sdp => new Set(sdp.split(/\r?\n/).map(l => l.split(' ')).filter(f => f[0].startsWith('a=candidate:') && f[7] === 'srflx').map(f => f[4]));

const sigCtx = (from, to, kind) => vault.ctx('p2p', from + '>' + to, kind);

const nonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

async function post(to, kind, desc, { n = nonce(), re } = {}) {
  const at = Date.now();
  const text = JSON.stringify({ type: desc.type, sdp: desc.sdp, at, n, ...(re ? { re } : {}) });
  const data = vault.isEnabled() ? await vault.sealText(text, sigCtx(me, to, kind)) : text;
  const { fs, db, uid } = ses;
  const ref = await fs.addDoc(fs.collection(db, 'users', uid, 'signal'), { from: me, to, kind, data, at });
  setTimeout(() => fs.deleteDoc(ref).catch(() => {}), REDIAL);
}

function replayed(n) {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 2 * SIGNAL_TTL) seen.delete(k);
  if (seen.has(n)) return true;
  seen.set(n, now);
  return false;
}

async function signal(doc) {
  const s = doc.data();
  ses?.fs.deleteDoc(doc.ref).catch(() => {});
  if (!live() || !s || s.to !== me || !DEV.test(s.from || '') || !['offer', 'answer'].includes(s.kind)) return;
  let desc;
  try {
    const text = vault.isEnabled() ? await vault.openText(s.data, sigCtx(s.from, me, s.kind))
      : vault.isEnvelope(s.data) ? null : s.data;
    if (text === null) throw new Error('sealed');
    desc = JSON.parse(text);
  } catch {
    badKey.set(s.from, Date.now());
    return repaint();
  }
  if (!desc || desc.type !== s.kind || typeof desc.sdp !== 'string' || desc.sdp.length > 60000) return;
  if (!Number.isFinite(desc.at) || Math.abs(Date.now() - desc.at) > SIGNAL_TTL) return;
  if (typeof desc.n !== 'string' || !NONCE.test(desc.n) || replayed(desc.n)) return;
  const sdp = { type: desc.type, sdp: desc.sdp };
  if (s.kind === 'offer') {
    const old = conns.get(s.from);
    if (old?.initiator && old.dc?.readyState !== 'open' && me < s.from) return;
    if (old) drop(s.from);
    const c = conn(s.from, false);
    c.pc.ondatachannel = e => wire(c, e.channel);
    c.theirs = outside(sdp.sdp);
    await c.pc.setRemoteDescription(sdp);
    await c.pc.setLocalDescription(await c.pc.createAnswer());
    await gathered(c.pc);
    c.ours = outside(c.pc.localDescription.sdp);
    if (conns.get(s.from) === c) await post(s.from, 'answer', c.pc.localDescription, { re: desc.n });
  } else {
    const c = conns.get(s.from);
    if (c?.initiator && c.nonce && desc.re === c.nonce && c.pc.signalingState === 'have-local-offer') {
      c.heard = true;
      c.theirs = outside(sdp.sdp);
      await c.pc.setRemoteDescription(sdp);
    }
  }
}

function drop(dev) {
  const c = conns.get(dev);
  if (!c) return;
  conns.delete(dev);
  if (!c.opened) {
    unreach.set(dev, Date.now());
    why.set(dev, !c.heard ? 'silent' : [...c.theirs].some(ip => c.ours.has(ip)) ? 'lan' : 'nat');
  }
  clearTimeout(c.timer);
  clearTimeout(c.idle);
  try { c.dc?.close(); } catch {}
  try { c.pc.close(); } catch {}
  for (const [id, d] of inflight) if (d === dev) inflight.delete(id);
  repaint();
  pump();
}

function touch(c) {
  clearTimeout(c.idle);
  c.idle = setTimeout(() => {
    if (c.rx || c.busy || [...inflight.values()].includes(c.dev)) return touch(c);
    drop(c.dev);
  }, IDLE);
}

function wire(c, dc) {
  c.dc = dc;
  dc.binaryType = 'arraybuffer';
  dc.bufferedAmountLowThreshold = 1 << 20;
  dc.onopen = () => {
    c.opened = true;
    unreach.delete(c.dev);
    why.delete(c.dev);
    badKey.delete(c.dev);
    clearTimeout(c.timer);
    touch(c);
    if (want.size) send(c, { t: 'has', ids: [...want] });
    repaint();
  };
  dc.onclose = () => conns.get(c.dev) === c && drop(c.dev);
  dc.onmessage = e => {
    touch(c);
    if (typeof e.data === 'string') text(c, e.data).catch(err => console.error(err));
    else frame(c, e.data);
  };
}

const send = (c, msg) => { if (c.dc?.readyState === 'open') c.dc.send(JSON.stringify(msg)); };
const ids = v => Array.isArray(v) ? v.filter(id => typeof id === 'string' && attach.ID.test(id)).slice(0, 2000) : [];

async function text(c, raw) {
  let m;
  try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m.t !== 'string') return;
  if (m.t === 'has') {
    const mine = [], no = [];
    for (const id of ids(m.ids)) (await attach.have(id) ? mine : no).push(id);
    send(c, { t: 'have', ids: mine, no });
  } else if (m.t === 'have') {
    ids(m.ids).forEach(id => { c.has.add(id); c.no.delete(id); });
    ids(m.no).forEach(id => c.has.has(id) || c.no.add(id));
    repaint();
    pump();
  } else if (m.t === 'get' && attach.ID.test(m.id)) {
    if (c.queued >= QUEUE) return;
    c.queued++;
    c.out = c.out.then(() => serve(c, m.id, Number.isSafeInteger(m.from) && m.from >= 0 ? m.from : 0))
      .catch(err => console.error(err)).finally(() => c.queued--);
  } else if (m.t === 'meta' && c.rx?.id === m.id && !c.rx.ready) {
    if (!Number.isSafeInteger(m.size) || m.size < 0 || m.size > attach.MAX) return fail(c, m.id);
    const rx = c.rx;
    rx.n = Math.max(1, Math.ceil(m.size / attach.CHUNK));
    rx.size = m.size;
    rx.ready = true;
    rx.at = Date.now();
    rx.q = rx.q.then(() => attach.begin(m.id, { type: m.type, size: m.size, name: m.name }));
  } else if (m.t === 'end' && c.rx?.id === m.id) {
    const rx = c.rx;
    let done = false;
    try {
      await (rx.q = rx.q.then(() => rx.batch.length && attach.putChunks(rx.id, rx.batch.splice(0))));
      done = await attach.finish(rx.id);
    } catch (err) { console.error(err); }
    if (c.rx === rx) c.rx = null;
    inflight.delete(rx.id);
    if (done || await attach.have(rx.id)) {
      want.delete(rx.id);
      attach.setStatus(rx.id, null);
      attach.ensure(rx.id);
    } else c.has.delete(rx.id);
    repaint();
    pump();
  } else if (m.t === 'none' && c.rx?.id === m.id) fail(c, m.id);
}

function fail(c, id) {
  c.has.delete(id);
  if (c.rx?.id === id) c.rx = null;
  inflight.delete(id);
  repaint();
  pump();
}

async function pump() {
  for (const c of opened()) {
    if (c.rx) continue;
    const id = [...want].find(x => c.has.has(x) && !inflight.has(x));
    if (!id) continue;
    inflight.set(id, c.dev);
    const rx = c.rx = { id, n: 0, size: 0, i: -1, ready: false, batch: [], parts: [], q: Promise.resolve(), at: Date.now() };
    const from = await attach.resumeAt(id).catch(() => 0);
    if (c.rx !== rx) continue;
    send(c, { t: 'get', id, from });
    attach.setStatus(id, { s: 'transfer', pct: 0, from: nameOf(c.dev), sub: where(id) });
  }
}

function frame(c, buf) {
  const rx = c.rx;
  if (!rx?.ready || buf.byteLength < 8) return;
  const v = new DataView(buf);
  const i = v.getUint32(0), part = v.getUint16(4), parts = v.getUint16(6);
  const size = Math.max(0, Math.min(attach.CHUNK, rx.size - i * attach.CHUNK));
  if (i >= rx.n || part !== rx.parts.length || (part && i !== rx.i) || parts !== Math.max(1, Math.ceil(size / PART))
    || buf.byteLength - 8 > PART) return fail(c, rx.id);
  rx.i = i;
  rx.at = Date.now();
  rx.parts.push(new Uint8Array(buf, 8));
  if (rx.parts.length < parts) return;
  const bytes = new Uint8Array(rx.parts.reduce((n, p) => n + p.length, 0));
  if (bytes.length !== size) return fail(c, rx.id);
  let at = 0;
  for (const p of rx.parts) { bytes.set(p, at); at += p.length; }
  rx.parts = [];
  rx.batch.push([i, bytes]);
  if (rx.batch.length >= 16) {
    const out = rx.batch.splice(0);
    rx.q = rx.q.then(() => attach.putChunks(rx.id, out));
    rx.q.catch(() => c.rx === rx && fail(c, rx.id));
  }
  const pct = Math.floor((i + 1) / rx.n * 100);
  if (pct !== attach.statusOf(rx.id)?.pct) { attach.setStatus(rx.id, { s: 'transfer', pct, from: nameOf(c.dev), sub: where(rx.id) }); paint(); }
}

const drained = dc => new Promise(res => {
  const done = () => { dc.removeEventListener('bufferedamountlow', done); dc.removeEventListener('close', done); res(); };
  dc.addEventListener('bufferedamountlow', done);
  dc.addEventListener('close', done);
});

async function serve(c, id, from) {
  const info = await attach.info(id).catch(() => null);
  if (!info) return send(c, { t: 'none', id });
  c.busy = true;
  sending.set(id, { dev: c.dev, pct: 0 });
  paint();
  try {
    send(c, { t: 'meta', id, type: info.m.type, size: info.m.size, name: info.m.name });
    for (let i = from; i < info.n; i++) {
      const bytes = await attach.chunk(id, i, info.m);
      const parts = Math.max(1, Math.ceil(bytes.length / PART));
      for (let p = 0; p < parts; p++) {
        if (c.dc?.readyState !== 'open') return;
        if (c.dc.bufferedAmount > 8 << 20) await drained(c.dc);
        const body = bytes.subarray(p * PART, (p + 1) * PART);
        const f = new Uint8Array(8 + body.length);
        const v = new DataView(f.buffer);
        v.setUint32(0, i);
        v.setUint16(4, p);
        v.setUint16(6, parts);
        f.set(body, 8);
        c.dc.send(f);
      }
      touch(c);
      const pct = Math.floor((i + 1) / info.n * 100);
      if (pct !== sending.get(id)?.pct) { sending.set(id, { dev: c.dev, pct }); paint(); }
    }
    send(c, { t: 'end', id });
  } finally { c.busy = false; sending.delete(id); paint(); }
}
