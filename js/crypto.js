
const META_KEY = 'npplus.enc';
const ITERATIONS = 1e6;
const ENC_PREFIX = 'np2:';
const AAD_NS = 'natino/np2/';
const VERIFIER_TEXT = 'natino-ok';
const KEY_DB = 'npplus-enc-vault';
const KEY_STORE = 'k';
const RECOVERY_COUNT = 8;
const RECOVERY_PREFIX = 'NATINO-R1';
const PREVIOUS_WRAPPERS = 3;

const VERIFIER_CTX = 'vault:verifier';
const WRAPPER_CTX = 'vault:wrappedKey';
const RECOVERY_CTX = 'vault:recovery:';
const DESCRIPTOR_CTX = 'vault:descriptor';
const PASSKEY_KEY = 'npplus.enc-passkeys';
const PASSKEY_CTX = 'vault:passkey:';
const PASSKEY_INFO = 'natino/passkey/v1';

let dataKey = null;
let pending = null;
let leaving = false;
let warn = () => {};

export const onWarning = fn => (warn = typeof fn === 'function' ? fn : () => {});
export const available = () => typeof crypto !== 'undefined' && !!crypto.subtle;


function readMeta() {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) || 'null');
    return m && m.salt && m.verifier ? m : null;
  } catch { return null; }
}

function writeMeta(m) {
  try {
    const s = JSON.stringify(m);
    localStorage.setItem(META_KEY, s);
    return localStorage.getItem(META_KEY) === s;
  } catch { return false; }
}

export const isEnabled = () => !leaving && !!readMeta();
export const isUnlocked = () => !!dataKey;
export const isRemembered = () => !!(readMeta() || {}).remember;
export const recoveryCount = () => {
  const m = readMeta();
  return m && Array.isArray(m.recovery) ? m.recovery.length : 0;
};


function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function bytes(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const url64 = s => s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
const randomHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));


async function deriveBits(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(String(passphrase || '').normalize('NFC')),
    'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: iterations || ITERATIONS, hash: 'SHA-256' }, base, 256));
}

const importAes = raw => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
const deriveKey = async (pass, salt, iters) => importAes(await deriveBits(pass, salt, iters));


export const isEnvelope = s => typeof s === 'string' && s.startsWith(ENC_PREFIX);

function aad(context) {
  if (typeof context !== 'string' || !context) throw new Error('Encrypted fields need a context.');
  return new TextEncoder().encode(AAD_NS + context);
}

export const ctx = (collection, id, field) =>
  `${collection}:${id === undefined || id === null ? '' : id}:${field}`;

function pad(b) {
  const bucket = b.length + 4 <= 8192 ? 256 : 1024;
  const out = new Uint8Array(Math.ceil((b.length + 4) / bucket) * bucket);
  new DataView(out.buffer).setUint32(0, b.length, false);
  out.set(b, 4);
  return out;
}

function unpad(b) {
  if (b.length < 4) throw new Error('Malformed encrypted field.');
  const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0, false);
  if (n > b.length - 4) throw new Error('Malformed encrypted field.');
  return b.subarray(4, 4 + n);
}

async function encBytes(key, raw, context) {
  const additionalData = aad(context);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, pad(raw));
  return ENC_PREFIX + b64(iv) + ':' + b64(new Uint8Array(ct));
}

async function decBytes(key, envelope, context) {
  if (!isEnvelope(envelope)) throw new Error('Malformed encrypted field.');
  const rest = envelope.slice(ENC_PREFIX.length);
  const cut = rest.indexOf(':');
  if (cut < 0) throw new Error('Malformed encrypted field.');
  const iv = bytes(rest.slice(0, cut));
  const ct = bytes(rest.slice(cut + 1));
  if (iv.length !== 12 || ct.length < 16) throw new Error('Malformed encrypted field.');
  return unpad(new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad(context) }, key, ct)));
}

const encField = (key, text, context) => encBytes(key, new TextEncoder().encode(String(text)), context);
const decField = async (key, env, context) => new TextDecoder().decode(await decBytes(key, env, context));


const makeCode = id => RECOVERY_PREFIX + '-' + id + '-' + randomHex(16).match(/.{8}/g).join('-');

function parseCodes(value) {
  const src = String(value || '').toUpperCase();
  const out = [], seen = new Set();
  let from = 0;
  while (from < src.length) {
    const start = src.indexOf('NATINO', from);
    if (start < 0) break;
    const m = src.slice(start, start + 128).replace(/[^A-Z0-9]/g, '').match(/^NATINOR1([A-F0-9]{8})([A-F0-9]{32})/);
    if (m) {
      const code = RECOVERY_PREFIX + '-' + m[1] + '-' + m[2].match(/.{8}/g).join('-');
      if (!seen.has(code)) { seen.add(code); out.push({ id: m[1], code }); }
    }
    from = start + 6;
  }
  return out;
}

const codeKey = async code =>
  importAes(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))));

async function buildRecovery(rawDataKey, count = RECOVERY_COUNT) {
  const used = new Set(), rows = [];
  while (rows.length < count) {
    const id = randomHex(4);
    if (used.has(id)) continue;
    used.add(id);
    rows.push({ id, code: makeCode(id) });
  }
  const recovery = await Promise.all(rows.map(async r => ({
    id: r.id,
    wrappedKey: await encBytes(await codeKey(r.code), rawDataKey, RECOVERY_CTX + r.id),
  })));
  return { recovery, codes: rows.map(r => r.code) };
}


const unwrap = async (meta, passphrase) =>
  decBytes(await deriveKey(passphrase, bytes(meta.salt), meta.iterations || ITERATIONS),
    meta.wrappedKey, WRAPPER_CTX);

async function verified(rawDataKey, verifier) {
  const key = await importAes(rawDataKey);
  if (await decField(key, verifier, VERIFIER_CTX) !== VERIFIER_TEXT) throw new Error('Key verification failed.');
  return key;
}

const signable = d => { const { sig, ...rest } = portable(d) || {}; return JSON.stringify(rest); };
const digest = async s => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
const sign = async (meta, key) => ({ ...meta, sig: await encField(key, await digest(signable(meta)), DESCRIPTOR_CTX) });

async function signedBy(d, key) {
  if (!d || typeof d.sig !== 'string') return false;
  try { return await decField(key, d.sig, DESCRIPTOR_CTX) === await digest(signable(d)); }
  catch { return false; }
}

const trusted = async (d, key) => (d && d.sig ? signedBy(d, key) : !(readMeta() || {}).strict);

const usesKey = async (d, key) => {
  try { return await decField(key, d.verifier, VERIFIER_CTX) === VERIFIER_TEXT; }
  catch { return false; }
};

const revised = (meta, changes) => ({
  ...meta, ...changes,
  wrapperRevision: Math.max(0, Number(meta && meta.wrapperRevision) || 0) + 1,
  changedAt: new Date().toISOString(),
});

export async function keyIsCurrent() {
  const meta = readMeta();
  if (!meta || !dataKey) return false;
  try { return await decField(dataKey, meta.verifier, VERIFIER_CTX) === VERIFIER_TEXT; }
  catch { return false; }
}

export const canPersist = async () => (isEnabled() ? keyIsCurrent() : true);

export async function verifyPassphrase(passphrase) {
  const meta = readMeta();
  if (!meta || !passphrase) return false;
  try { await verified(await unwrap(meta, passphrase), meta.verifier); return true; }
  catch { return false; }
}


const openKeyDB = () => new Promise((res, rej) => {
  const req = indexedDB.open(KEY_DB, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(KEY_STORE);
  req.onsuccess = () => res(req.result);
  req.onerror = () => rej(req.error || new Error('Could not open the key store.'));
});

async function keyTx(mode, fn) {
  const db = await openKeyDB();
  const t = db.transaction(KEY_STORE, mode);
  fn(t.objectStore(KEY_STORE));
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
  db.close();
}

const storeRemembered = key => keyTx('readwrite', s => { s.put(key, 'k'); });
const clearRemembered = () => keyTx('readwrite', s => { s.delete('k'); });
const loadRemembered = async () => {
  const db = await openKeyDB();
  const req = db.transaction(KEY_STORE, 'readonly').objectStore(KEY_STORE).get('k');
  const key = await new Promise((res, rej) => {
    req.onsuccess = () => res(req.result || null);
    req.onerror = () => rej(req.error);
  });
  db.close();
  return key;
};


export async function setup(passphrase) {
  if (isEnabled()) throw new Error('Encryption is already on.');
  if (!passphrase) throw new Error('Enter a passphrase.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrappingKey = await deriveKey(passphrase, salt, ITERATIONS);
  const rawDataKey = crypto.getRandomValues(new Uint8Array(32));
  const key = await importAes(rawDataKey);
  const wrappedKey = await encBytes(wrappingKey, rawDataKey, WRAPPER_CTX);
  const verifier = await encField(key, VERIFIER_TEXT, VERIFIER_CTX);
  const built = await buildRecovery(rawDataKey);
  const meta = await sign({
    v: 2, iterations: ITERATIONS, salt: b64(salt), wrappedKey, verifier,
    recovery: built.recovery, wrapperRevision: 1,
    changedAt: new Date().toISOString(), remember: false,
  }, key);
  if (!writeMeta(meta)) throw new Error('Could not save encryption metadata.');
  dataKey = key;
  return { codes: built.codes };
}

async function unlockFromPrevious(meta, passphrase) {
  const previous = (Array.isArray(meta.previous) ? meta.previous : []).filter(validDescriptor);
  for (const candidate of previous) {
    let key;
    try { key = await verified(await unwrap(candidate, passphrase), candidate.verifier); }
    catch { continue; }
    const restored = await sign({
      ...candidate,
      remember: !!meta.remember,
      wrapperRevision: Math.max(Number(meta.wrapperRevision) || 0, Number(candidate.wrapperRevision) || 0) + 1,
      changedAt: new Date().toISOString(),
      previous: [portable(meta), ...previous.filter(x => x !== candidate)].slice(0, PREVIOUS_WRAPPERS),
    }, key);
    if (!writeMeta(restored)) return null;
    warn('Restored this device’s previous encryption settings — the ones that arrived from sync did not match your passphrase.');
    return { meta: restored, key };
  }
  return null;
}

export async function unlock(passphrase) {
  if (await unlockPending(passphrase)) return true;
  let meta = readMeta();
  if (!meta) return false;
  let key = null;
  try { key = await verified(await unwrap(meta, passphrase), meta.verifier); } catch { key = null; }
  if (!key) {
    const healed = await unlockFromPrevious(meta, passphrase);
    if (!healed) return false;
    meta = healed.meta; key = healed.key;
  }
  dataKey = key;
  if (meta.remember) { try { await storeRemembered(key); } catch {} }
  await settle(key);
  return true;
}

export const setPending = d => { pending = validDescriptor(d) ? portable(d) : null; };

async function unlockPending(passphrase) {
  const d = pending;
  if (!d) return false;
  let key;
  try { key = await verified(await unwrap(d, passphrase), d.verifier); } catch { return false; }
  pending = null;
  if (!(await trusted(d, key))) {
    warn('Encryption settings from sync failed their signature check and were rejected. This device keeps its own.');
    return false;
  }
  await adopt(d, key);
  return true;
}

async function adopt(d, key) {
  const old = readMeta();
  const remember = !!(old && old.remember);
  const next = { ...portable(d), remember, previous: stackPrevious(old, d), strict: !!(old && old.strict) || !!d.sig };
  if (!writeMeta(next)) throw new Error('Could not save encryption metadata.');
  dataKey = key;
  if (remember) { try { await storeRemembered(key); } catch {} } else { try { await clearRemembered(); } catch {} }
}

async function settle(key) {
  const d = pending;
  pending = null;
  let meta = readMeta();
  if (!meta) return;
  if (d) {
    if (await usesKey(d, key) && await trusted(d, key)) return adopt(d, key);
    return outrank(d, key);
  }
  if (!(await signedBy(meta, key))) writeMeta(await sign(revised(meta, {}), key));
}

async function outrank(d, key) {
  const meta = readMeta();
  if (!meta) return;
  warn('Encryption settings from sync did not check out and were not installed. This device’s settings are kept.');
  const top = Math.max(Number(meta.wrapperRevision) || 0, Number(d && d.wrapperRevision) || 0);
  writeMeta(await sign(revised({ ...meta, wrapperRevision: top }, {}), key));
}

export const reclaim = async d => { if (dataKey) await outrank(d, dataKey); };

export async function tryRemembered() {
  const meta = readMeta();
  if (!meta || !meta.remember) return false;
  let key = null;
  try { key = await loadRemembered(); } catch { key = null; }
  if (!key) return false;
  try {
    if (await decField(key, meta.verifier, VERIFIER_CTX) !== VERIFIER_TEXT) return false;
  } catch { return false; }
  dataKey = key;
  await settle(key);
  return true;
}

export const lock = () => { dataKey = null; };

export async function setRemember(on) {
  if (!dataKey) throw new Error('Locked.');
  const meta = readMeta();
  if (!meta) throw new Error('Encryption is not on.');
  const next = { ...meta, remember: !!on };
  if (!on) {
    if (!writeMeta(next)) throw new Error('Could not save that setting.');
    await clearRemembered();
    return;
  }
  try {
    await storeRemembered(dataKey);
    const stored = await loadRemembered();
    if (!stored || await decField(stored, meta.verifier, VERIFIER_CTX) !== VERIFIER_TEXT)
      throw new Error('This browser did not keep the key.');
    if (!writeMeta(next)) throw new Error('Could not save that setting.');
  } catch (e) {
    try { await clearRemembered(); } catch {}
    throw e;
  }
}

export async function changePassphrase(oldPass, newPass) {
  const meta = readMeta();
  if (!meta) return { ok: false, error: 'Encryption is not on.' };
  if (!newPass) return { ok: false, error: 'Enter a new passphrase.' };
  let rawDataKey, key;
  try {
    rawDataKey = await unwrap(meta, oldPass);
    key = await verified(rawDataKey, meta.verifier);
  } catch { return { ok: false, error: 'That current passphrase isn’t right.' }; }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrappedKey = await encBytes(await deriveKey(newPass, salt, ITERATIONS), rawDataKey, WRAPPER_CTX);
  const next = await sign(revised(meta, {
    v: 2, iterations: ITERATIONS, salt: b64(salt), wrappedKey,
    verifier: meta.verifier, recovery: Array.isArray(meta.recovery) ? meta.recovery : [],
    remember: !!meta.remember, previous: [],
  }), key);
  if (!writeMeta(next)) return { ok: false, error: 'Could not save the new passphrase safely.' };
  dataKey = key;
  if (next.remember) { try { await storeRemembered(key); } catch {} }
  return { ok: true };
}

export async function newRecoveryCodes(passphrase) {
  const meta = readMeta();
  if (!meta) return { ok: false, error: 'Encryption is not on.' };
  let rawDataKey, key;
  try {
    rawDataKey = await unwrap(meta, passphrase);
    key = await verified(rawDataKey, meta.verifier);
  } catch { return { ok: false, error: 'That passphrase isn’t right.' }; }
  try {
    const built = await buildRecovery(rawDataKey);
    const next = await sign(revised(meta, { recovery: built.recovery, previous: [] }), key);
    if (!writeMeta(next)) return { ok: false, error: 'Could not save the recovery codes safely.' };
    dataKey = key;
    if (next.remember) { try { await storeRemembered(key); } catch {} }
    return { ok: true, codes: built.codes };
  } catch { return { ok: false, error: 'Could not generate recovery codes.' }; }
}

export async function recoverWithCode(code, newPass) {
  const meta = readMeta();
  if (!meta) return { ok: false, error: 'No encrypted vault here.' };
  if (!newPass) return { ok: false, error: 'Enter a new passphrase.' };
  const candidates = parseCodes(code);
  const sources = [meta, ...(Array.isArray(meta.previous) ? meta.previous : []).filter(validDescriptor)];

  let used = null, rawDataKey = null, key = null, source = null;
  for (const from of sources) {
    for (const candidate of candidates) {
      const entry = (Array.isArray(from.recovery) ? from.recovery : []).find(i => i.id === candidate.id);
      if (!entry) continue;
      try {
        const raw = await decBytes(await codeKey(candidate.code), entry.wrappedKey, RECOVERY_CTX + entry.id);
        key = await verified(raw, from.verifier);
        used = candidate; rawDataKey = raw; source = from;
        break;
      } catch {}
    }
    if (used) break;
  }
  if (!used) return { ok: false, error: 'That recovery code is not valid.' };

  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const wrappedKey = await encBytes(await deriveKey(newPass, salt, ITERATIONS), rawDataKey, WRAPPER_CTX);
    const remaining = (Array.isArray(source.recovery) ? source.recovery : []).filter(i => i.id !== used.id);
    const next = await sign(revised(meta, {
      v: 2, iterations: ITERATIONS, salt: b64(salt), wrappedKey,
      verifier: source.verifier, recovery: remaining, remember: false, previous: [],
    }), key);
    if (!writeMeta(next)) return { ok: false, error: 'Could not save the recovered vault safely.' };
    dataKey = key;
    try { await clearRemembered(); } catch {}
    await settle(key);
    return { ok: true, remaining: remaining.length };
  } catch { return { ok: false, error: 'Could not recover the vault.' }; }
}


function readPasskeys() {
  try {
    const l = JSON.parse(localStorage.getItem(PASSKEY_KEY) || '[]');
    return Array.isArray(l) ? l.filter(p => p && typeof p.id === 'string' && typeof p.salt === 'string' && isEnvelope(p.wrappedKey)) : [];
  } catch { return []; }
}

function writePasskeys(list) {
  try {
    list.length ? localStorage.setItem(PASSKEY_KEY, JSON.stringify(list)) : localStorage.removeItem(PASSKEY_KEY);
    return true;
  } catch { return false; }
}

export const passkeyCount = () => (isEnabled() ? readPasskeys().length : 0);
export const passkeysSupported = () => typeof PublicKeyCredential !== 'undefined' && !!navigator.credentials?.create && !!navigator.credentials?.get;

async function prfKey(secret, id) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: bytes(id), info: new TextEncoder().encode(PASSKEY_INFO) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function prfOf(list) {
  const cred = await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    allowCredentials: list.map(p => ({ type: 'public-key', id: bytes(p.id) })),
    userVerification: 'required',
    timeout: 120000,
    extensions: { prf: { evalByCredential: Object.fromEntries(list.map(p => [url64(p.id), { first: bytes(p.salt) }])) } },
  } });
  const first = cred?.getClientExtensionResults?.().prf?.results?.first;
  return first ? { id: b64(new Uint8Array(cred.rawId)), secret: new Uint8Array(first) } : null;
}

const NO_PRF = 'That passkey can’t unlock notes: its provider doesn’t support the PRF extension. Try this device’s own fingerprint, face, PIN or Windows Hello.';
const cancelled = e => e?.name === 'NotAllowedError' || e?.name === 'AbortError';

export async function addPasskey(passphrase, { platform = false, name = 'Natino notes' } = {}) {
  const meta = readMeta();
  if (!meta) return { ok: false, error: 'Encryption is not on.' };
  if (!passkeysSupported()) return { ok: false, error: 'Passkeys aren’t available here.' };
  let raw, key;
  try { raw = await unwrap(meta, passphrase); key = await verified(raw, meta.verifier); }
  catch { return { ok: false, error: 'That passphrase isn’t right.' }; }
  let caps = null;
  try { caps = await PublicKeyCredential.getClientCapabilities?.(); } catch {}
  if (caps && caps['extension:prf'] === false) return { ok: false, error: NO_PRF };
  const salt = crypto.getRandomValues(new Uint8Array(32));
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'Natino' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name, displayName: name },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required', ...platform ? { authenticatorAttachment: 'platform' } : {} },
      timeout: 120000,
      extensions: { prf: { eval: { first: salt } } },
    } });
  } catch (e) { return { ok: false, error: cancelled(e) ? '' : 'Couldn’t create the passkey: ' + (e?.message || e) }; }
  const id = b64(new Uint8Array(cred.rawId)), ext = cred.getClientExtensionResults?.().prf;
  let secret = ext?.results?.first ? new Uint8Array(ext.results.first) : null;
  if (!secret && ext?.enabled !== false) {
    try { secret = (await prfOf([{ id, salt: b64(salt) }]))?.secret || null; }
    catch (e) { if (cancelled(e)) return { ok: false, error: '' }; }
  }
  if (!secret) {
    PublicKeyCredential.signalUnknownCredential?.({ rpId: location.hostname, credentialId: url64(id) })?.catch?.(() => {});
    return { ok: false, error: NO_PRF };
  }
  const wrappedKey = await encBytes(await prfKey(secret, id), raw, PASSKEY_CTX + id);
  const entry = { id, salt: b64(salt), wrappedKey, platform: !!platform, at: Date.now() };
  if (!writePasskeys([...readPasskeys().filter(p => p.id !== id), entry])) return { ok: false, error: 'Couldn’t save the passkey.' };
  dataKey = key;
  return { ok: true };
}

export async function unlockWithPasskey() {
  const meta = readMeta(), list = readPasskeys();
  if (!meta || !list.length) return { ok: false, error: 'No passkey is set up on this device.' };
  let got;
  try { got = await prfOf(list); } catch (e) { return { ok: false, error: cancelled(e) ? '' : 'The passkey didn’t work: ' + (e?.message || e) }; }
  const entry = got && list.find(p => p.id === got.id);
  if (!entry) return { ok: false, error: 'That passkey can’t unlock notes on this device.' };
  let key;
  try { key = await verified(await decBytes(await prfKey(got.secret, entry.id), entry.wrappedKey, PASSKEY_CTX + entry.id), meta.verifier); }
  catch { return { ok: false, error: 'Your encryption key changed since this passkey was set up. Unlock with your passphrase, then set the passkey up again.' }; }
  dataKey = key;
  if (meta.remember) { try { await storeRemembered(key); } catch {} }
  await settle(key);
  return { ok: true };
}

export function removePasskeys() {
  for (const p of readPasskeys()) globalThis.PublicKeyCredential?.signalUnknownCredential?.({ rpId: location.hostname, credentialId: url64(p.id) })?.catch?.(() => {});
  return writePasskeys([]);
}

export async function disable(rewrite) {
  if (!dataKey) throw new Error('Locked.');
  leaving = true;
  try { await rewrite?.(); } finally { leaving = false; }
  pending = null;
  writePasskeys([]);
  localStorage.removeItem(META_KEY);
  if (localStorage.getItem(META_KEY) !== null) throw new Error('Could not remove encryption metadata.');
  try { await clearRemembered(); } catch {}
  dataKey = null;
}


const bodyCtx = id => ctx('notes', id, 'body');
const recCtx = id => ctx('notes', id, 'record');
const REC_PREFIX = 'np3:';
const SEALED = ['body', 'pinned', 'color', 'folder', 'created', 'updated', 'rev', 'deleted'];
const isRecord = s => typeof s === 'string' && s.startsWith(REC_PREFIX);

export async function encryptNote(rec) {
  if (!dataKey) throw new Error('Locked.');
  if (typeof rec.body !== 'string') throw new Error('Note body must be text.');
  const env = await encField(dataKey, JSON.stringify(Object.fromEntries(SEALED.map(k => [k, rec[k]]))), recCtx(rec.id));
  return { id: rec.id, body: REC_PREFIX + env.slice(ENC_PREFIX.length), updated: rec.updated };
}

export async function decryptNote(rec, { legacy = false } = {}) {
  if (!dataKey) throw new Error('Locked.');
  if (isRecord(rec.body)) {
    const inner = JSON.parse(await decField(dataKey, ENC_PREFIX + rec.body.slice(REC_PREFIX.length), recCtx(rec.id)));
    if (!inner || typeof inner.body !== 'string') throw new Error('Malformed encrypted note.');
    return { ...Object.fromEntries(SEALED.filter(k => k in inner).map(k => [k, inner[k]])), id: rec.id };
  }
  if (!isEnvelope(rec.body)) throw new Error('Not an encrypted note.');
  if (!legacy) throw new Error('Refusing a legacy envelope without authenticated metadata.');
  return { ...rec, body: await decField(dataKey, rec.body, bodyCtx(rec.id)) };
}

export const sealText = (text, context) => { if (!dataKey) throw new Error('Locked.'); return encField(dataKey, text, context); };
export const openText = (env, context) => { if (!dataKey) throw new Error('Locked.'); return decField(dataKey, env, context); };

export async function sealBytes(raw, context) {
  if (!dataKey) throw new Error('Locked.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(context) }, dataKey, raw));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
export async function openBytes(sealed, context) {
  if (!dataKey) throw new Error('Locked.');
  const b = new Uint8Array(sealed);
  if (b.length < 28) throw new Error('Malformed encrypted chunk.');
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: aad(context) }, dataKey, b.subarray(12)));
}
export const isLegacy = rec => !!rec && isEnvelope(rec.body);
export const noteLooksEncrypted = rec => !!rec && (isRecord(rec.body) || isEnvelope(rec.body));
export const noteHoldsPlaintext = rec => !!rec && typeof rec.body === 'string' && !noteLooksEncrypted(rec);


function portable(d) {
  if (!d) return null;
  const out = { v: d.v || 2, iterations: d.iterations || ITERATIONS, salt: d.salt, verifier: d.verifier };
  if (d.wrappedKey) out.wrappedKey = d.wrappedKey;
  if (Number.isSafeInteger(d.wrapperRevision) && d.wrapperRevision > 0) out.wrapperRevision = d.wrapperRevision;
  if (typeof d.changedAt === 'string' && d.changedAt) out.changedAt = d.changedAt;
  if (Array.isArray(d.recovery) && d.recovery.length)
    out.recovery = d.recovery.map(x => ({ id: x.id, wrappedKey: x.wrappedKey }));
  if (typeof d.sig === 'string') out.sig = d.sig;
  return out;
}

export const syncDescriptor = () => portable(readMeta());

function validDescriptor(d) {
  if (!d || d.v !== 2 || !Number.isInteger(d.iterations) || d.iterations < 1e5 || d.iterations > 5e6) return false;
  if (typeof d.salt !== 'string' || typeof d.verifier !== 'string' || typeof d.wrappedKey !== 'string') return false;
  if (!isEnvelope(d.verifier) || !isEnvelope(d.wrappedKey)) return false;
  if (d.sig !== undefined && !isEnvelope(d.sig)) return false;
  if (d.wrapperRevision !== undefined && (!Number.isSafeInteger(d.wrapperRevision) || d.wrapperRevision < 1)) return false;
  if (d.changedAt !== undefined && (typeof d.changedAt !== 'string' || !Number.isFinite(Date.parse(d.changedAt)))) return false;
  if (d.recovery !== undefined) {
    if (!Array.isArray(d.recovery) || d.recovery.length > 20) return false;
    const ids = new Set();
    for (const i of d.recovery) {
      if (!i || !/^[A-F0-9]{8}$/.test(i.id || '') || !isEnvelope(i.wrappedKey) || ids.has(i.id)) return false;
      ids.add(i.id);
    }
  }
  try { return bytes(d.salt).length === 16; } catch { return false; }
}

export { validDescriptor };

export const descriptorMatches = d => {
  const here = syncDescriptor();
  return !!here && validDescriptor(d) && signable(here) === signable(d);
};

export function compareDescriptor(remote) {
  const here = syncDescriptor();
  if (!here || !validDescriptor(remote)) return -1;
  const there = portable(remote);
  if (signable(here) === signable(there)) return 0;
  const a = here.wrapperRevision || 0, b = there.wrapperRevision || 0;
  if (a !== b) return a > b ? 1 : -1;
  if (!a) return -1;
  const at = Date.parse(here.changedAt || '') || 0, bt = Date.parse(there.changedAt || '') || 0;
  if (at !== bt) return at > bt ? 1 : -1;
  return signable(here) > signable(there) ? 1 : -1;
}

export async function descriptorUsesCurrentKey(d) {
  if (!dataKey || !validDescriptor(d)) return false;
  return usesKey(d, dataKey);
}

export const descriptorTrusted = async d => !!dataKey && validDescriptor(d) && trusted(d, dataKey);

export function markStrict() {
  const meta = readMeta();
  if (meta && meta.sig && !meta.strict) writeMeta({ ...meta, strict: true });
}

const dropsRecovery = (old, next) => {
  const here = (old && Array.isArray(old.recovery) ? old.recovery : []).map(x => x.id);
  if (!here.length) return false;
  const there = new Set((next && Array.isArray(next.recovery) ? next.recovery : []).map(x => x.id));
  return here.some(id => !there.has(id));
};

function stackPrevious(old, incoming) {
  const kept = (Array.isArray(old && old.previous) ? old.previous : []).filter(validDescriptor);
  const same = old && incoming && JSON.stringify(portable(old)) === JSON.stringify(portable(incoming));
  const stack = old && old.wrappedKey && incoming && !same &&
    (dropsRecovery(old, incoming) || !(Array.isArray(old.recovery) && old.recovery.length));
  if (!stack) return kept.slice(0, PREVIOUS_WRAPPERS);
  const outgoing = portable(old), serial = JSON.stringify(outgoing);
  return [outgoing, ...kept.filter(x => JSON.stringify(x) !== serial)].slice(0, PREVIOUS_WRAPPERS);
}

export async function installDescriptor(d, keepUnlocked) {
  if (!validDescriptor(d)) return false;
  const old = readMeta();
  const remember = !!(keepUnlocked && old && old.remember && dataKey);
  const next = { ...portable(d), remember, previous: stackPrevious(old, d), strict: !!(old && old.strict) || !!d.sig };
  if (!writeMeta(next)) return false;
  if (dropsRecovery(old, d))
    warn('The account’s encryption settings changed on another device. This device kept its previous recovery wrappers in case that was not you.');
  if (!keepUnlocked) {
    dataKey = null;
    try { await clearRemembered(); } catch {}
  } else if (remember) {
    try { await storeRemembered(dataKey); } catch {}
  }
  return true;
}
