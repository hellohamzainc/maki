const DB_NAME = 'notepad-plus';
const DB_VERSION = 3;
const NOTES = 'notes';
const META = 'meta';
const VERS = 'versions';
const SNAPS = 'snapshots';
const SNAPDATA = 'snapdata';
const BLOBS = 'blobs';
const CHUNKS = 'chunks';

let dbp = null;

export function db() {
  return dbp ||= open();
}

const open = () => new Promise((res, rej) => {
  const req = indexedDB.open(DB_NAME, DB_VERSION);
  req.onupgradeneeded = () => {
    const d = req.result;
    if (!d.objectStoreNames.contains(NOTES)) d.createObjectStore(NOTES, { keyPath: 'id' });
    if (!d.objectStoreNames.contains(META)) d.createObjectStore(META);
    if (!d.objectStoreNames.contains(VERS)) d.createObjectStore(VERS, { keyPath: 'key' }).createIndex('note', 'note');
    if (!d.objectStoreNames.contains(SNAPS)) d.createObjectStore(SNAPS, { keyPath: 'id' });
    if (!d.objectStoreNames.contains(SNAPDATA)) d.createObjectStore(SNAPDATA, { keyPath: 'id' });
    if (!d.objectStoreNames.contains(BLOBS)) d.createObjectStore(BLOBS, { keyPath: 'id' });
    if (!d.objectStoreNames.contains(CHUNKS)) d.createObjectStore(CHUNKS, { keyPath: 'key' });
  };
  req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); dbp = null; }; res(req.result); };
  req.onerror = () => rej(req.error);
});

const tx = async (store, mode, fn) => {
  const at = db();
  let d = await at;
  if (dbp !== at) d = await db(); // reopened meanwhile
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(Array.isArray(store) ? store[0] : store));
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
};

export const allNotes = () => tx(NOTES, 'readonly', s => s.getAll());
export const putNotes = notes => tx(NOTES, 'readwrite', s => { notes.forEach(n => s.put(n)); });
export const deleteNotes = ids => tx(NOTES, 'readwrite', s => { ids.forEach(id => s.delete(id)); });
export const getMeta = key => tx(META, 'readonly', s => s.get(key));
export const setMeta = (key, val) => tx(META, 'readwrite', s => { s.put(val, key); });
export const putVersion = v => tx(VERS, 'readwrite', s => { s.put(v); });
export const versionsOf = note => tx(VERS, 'readonly', s => s.index('note').getAll(note));
export const versionKeys = note => tx(VERS, 'readonly', s => s.index('note').getAllKeys(note));
export const allVersions = () => tx(VERS, 'readonly', s => s.getAll());
export const putVersions = vs => tx(VERS, 'readwrite', s => { vs.forEach(v => s.put(v)); });
export const deleteVersions = keys => tx(VERS, 'readwrite', s => { keys.forEach(k => s.delete(k)); });
export const snapshots = () => tx(SNAPS, 'readonly', s => s.getAll());
export const snapData = id => tx(SNAPDATA, 'readonly', s => s.get(id));
export const allSnapData = () => tx(SNAPDATA, 'readonly', s => s.getAll());
export const putSnapData = rows => tx(SNAPDATA, 'readwrite', s => { rows.forEach(r => s.put(r)); });
export const putSnapshot = (meta, data) => tx([SNAPS, SNAPDATA], 'readwrite', s => { s.put(meta); s.transaction.objectStore(SNAPDATA).put(data); });
export const deleteSnapshots = ids => tx([SNAPS, SNAPDATA], 'readwrite', s => { ids.forEach(id => { s.delete(id); s.transaction.objectStore(SNAPDATA).delete(id); }); });

export const chunkKey = (id, i) => id + ':' + i.toString(36).padStart(5, '0');
const span = id => IDBKeyRange.bound(id + ':', id + ':\uffff');
export const getBlob = id => tx(BLOBS, 'readonly', s => s.get(id));
export const allBlobs = () => tx(BLOBS, 'readonly', s => s.getAll());
export const putBlob = b => tx(BLOBS, 'readwrite', s => { s.put(b); });
export const chunksOf = id => tx(CHUNKS, 'readonly', s => s.getAll(span(id)));
export const chunkKeysOf = id => tx(CHUNKS, 'readonly', s => s.getAllKeys(span(id)));
export const getChunk = (id, i) => tx(CHUNKS, 'readonly', s => s.get(chunkKey(id, i)));
export const putChunks = rows => tx(CHUNKS, 'readwrite', s => { rows.forEach(r => s.put(r)); });
/* Old text outlives its record: in the write-ahead log until the last connection closes, in freed pages, and behind the end of a shorter record
   in a reused page. So the text rows step out, filler takes every free page and the rows go back, in one transaction (any failure undoes all of it),
   then reopening empties the log. WebKit keeps the log if the next open comes right behind the close, so there is a pause that reads and writes wait for. */
const FILL = 262144, FILL_MAX = 128 * 1048576, FILL_ROWS = 16;
const TEXT = [NOTES, VERS, SNAPDATA];
export async function wipeOld() {
  const { usage } = await navigator.storage?.estimate?.().catch(() => null) || {};
  const total = Math.ceil(Math.min(usage || FILL_MAX / 8, FILL_MAX) / FILL) + 4;
  const d = await db();
  await new Promise((res, rej) => {
    const t = d.transaction([...TEXT, CHUNKS], 'readwrite'), chunks = t.objectStore(CHUNKS), kept = [];
    t.oncomplete = () => res();
    t.onerror = t.onabort = () => rej(t.error || new Error('Could not clear old text.'));
    const back = () => {
      chunks.delete(IDBKeyRange.bound('~wipe:', '~wipe:\uffff'));
      TEXT.forEach((name, i) => { for (const row of kept[i]) t.objectStore(name).put(row); });
    };
    const fill = i => {
      if (i >= total) return back();
      let r;
      for (const end = Math.min(i + FILL_ROWS, total); i < end; i++) r = chunks.put({ key: '~wipe:' + i, data: new Uint8Array(FILL) });
      r.onsuccess = () => fill(i);
    };
    TEXT.forEach((name, i) => {
      const s = t.objectStore(name);
      s.getAll().onsuccess = e => {
        kept[i] = e.target.result;
        s.clear();
        if (i === TEXT.length - 1) fill(0);
      };
    });
  });
  const now = await db();
  now.close();
  dbp = new Promise(r => setTimeout(r, 400)).then(open);
  dbp.catch(() => { dbp = null; });
  await dbp;
}
/* The crash journal (js/store.js) leaves its text in localStorage's free pages and log. One value about as big as the quota allows takes the pages;
   WebKit saves every half second, so it has to stay that long. The log itself goes at the next launch, hence Quit Natino in js/main.js. */
const WIPE = 'npplus.wipe';
export async function wipeLocal() {
  const saved = () => new Promise(r => setTimeout(r, 1000));
  try {
    for (let n = 2300000; n > 1000; n >>= 1) try { localStorage.setItem(WIPE, '0'.repeat(n)); break; } catch {}
    await saved();
  } finally { localStorage.removeItem(WIPE); }
  await saved();
}
export const deleteBlobs = ids => tx([BLOBS, CHUNKS], 'readwrite', s => { ids.forEach(id => { s.delete(id); s.transaction.objectStore(CHUNKS).delete(span(id)); }); });
