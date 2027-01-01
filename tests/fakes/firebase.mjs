export const server = new Map();
export const faults = { commit: 0 };
export const commits = [];
let listener = null;
const apps = [];
export const getApps = () => apps;
export const initializeApp = options => { const a = { options }; apps.push(a); return a; };
export const deleteApp = async () => { apps.length = 0; };
export const auth = { currentUser: { uid: 'u1', isAnonymous: true } };
export const getAuth = () => auth;
export const signOut = async a => { a.currentUser = null; };
export const getDocsFromServer = async () => ({
  metadata: {}, docs: [...server].map(([id, row]) => ({ id, data: () => structuredClone(row) })),
});
export const getDocFromServer = async () => ({ metadata: {}, exists: () => !!auth.vault, data: () => auth.vault });
export const onAuthStateChanged = (a, cb) => { setTimeout(() => cb(a.currentUser)); return () => {}; };
export const initializeFirestore = () => ({});
export const getFirestore = () => ({});
export const persistentLocalCache = () => ({});
export const persistentMultipleTabManager = () => ({});
export const collection = (db, ...path) => ({ path: path.join('/') });
export const doc = (parent, ...path) => ({ path: [parent.path, ...path].filter(Boolean).join('/'), id: path[path.length - 1] });
export const getDoc = async () => ({ exists: () => false, data: () => null });
export const setDoc = async () => {};
export const deleteDoc = async ref => { server.delete(ref.id); };
export const terminate = async () => {};
export const clearIndexedDbPersistence = async () => {};
export function onSnapshot(ref, opts, next) {
  if (typeof opts === 'function') next = opts;
  if (ref.path?.endsWith('/notes')) listener = next;
  return () => { if (ref.path?.endsWith('/notes')) listener = null; };
}
export function writeBatch() {
  const ops = [];
  return { set: (ref, data) => ops.push([ref.id, structuredClone(data)]), delete: ref => ops.push([ref.id, null]), commit: async () => {
    if (faults.commit > 0) { faults.commit--; throw Object.assign(new Error('unavailable (fake)'), { code: 'unavailable' }); }
    commits.push(ops.map(([id, d]) => [id, d && d.updated]));
    ops.forEach(([id, d]) => d ? server.set(id, d) : server.delete(id));
  } };
}
export async function runTransaction(db, fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (faults.commit > 0) { faults.commit--; throw Object.assign(new Error('unavailable (fake)'), { code: 'unavailable' }); }
    const read = new Map(), ops = [];
    const tx = {
      get: async ref => { const d = server.get(ref.id); read.set(ref.id, d); return { exists: () => !!d, data: () => d && structuredClone(d) }; },
      set: (ref, data) => (ops.push([ref.id, structuredClone(data)]), tx),
    };
    const out = await fn(tx);
    await faults.race?.(attempt);
    if ([...read].some(([id, d]) => server.get(id) !== d)) continue;
    if (ops.length) commits.push(ops.map(([id, d]) => [id, d.updated]));
    ops.forEach(([id, d]) => server.set(id, d));
    return out;
  }
  throw Object.assign(new Error('aborted (fake)'), { code: 'aborted' });
}
export const listening = () => !!listener;
export const emit = (docs, fromCache) => listener({
  docChanges: () => docs.map(({ _type = 'modified', _id, ...d }) => ({ type: _type, doc: { id: _id ?? d.id, data: () => structuredClone(d) } })),
  metadata: { fromCache },
});
