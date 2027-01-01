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
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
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
  return dbp;
}

const tx = async (store, mode, fn) => {
  const d = await db();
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
export const deleteBlobs = ids => tx([BLOBS, CHUNKS], 'readwrite', s => { ids.forEach(id => { s.delete(id); s.transaction.objectStore(CHUNKS).delete(span(id)); }); });
