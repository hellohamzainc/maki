// Only browser windows participate. Never delete files through a saved handle.
const CLEAN = 'npplus.signout-cleanup';
const SESSION = 'natino-browser-session';
const blocked = 'Close other Natino tabs and windows, then try again.';
export const cleaning = () => !!localStorage.getItem(CLEAN);
export const beginCleanup = () => localStorage.setItem(CLEAN, 'firebase');
export const cacheCleared = () => localStorage.setItem(CLEAN, 'local');

function drop(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error(blocked));
  });
}

export async function finishCleanup(retry) {
  if (!cleaning()) return;
  if (localStorage.getItem(CLEAN) === 'firebase') {
    await retry();
    cacheCleared();
  }
  await Promise.all([drop('notepad-plus'), drop('npplus-enc-vault')]);
  if (globalThis.caches) await caches.delete('natino-shared');
  for (const storage of [localStorage, sessionStorage]) {
    for (const k of Object.keys(storage)) {
      if (k.startsWith('npplus.') && k !== CLEAN && k !== 'npplus.firebase') storage.removeItem(k);
    }
  }
  localStorage.removeItem(CLEAN);
}

// Hold a shared lock until navigation. Upgrade only if this is the last tab.
let release, freed;
export function enterSession() {
  if (!navigator.locks) return Promise.resolve();
  return new Promise((ready, reject) => {
    freed = navigator.locks.request(SESSION, { mode: 'shared' }, () => new Promise(done => {
      release = done;
      ready();
    }));
    freed.catch(reject);
  });
}

export async function alone(work) {
  if (!release) throw new Error('This browser cannot check for other Natino tabs. Use a browser with Web Locks.');
  release();
  release = null;
  try {
    // The browser frees a lock a moment after its callback ends, so our own would still look taken.
    await freed;
    await navigator.locks.request(SESSION, { ifAvailable: true }, async lock => {
      if (!lock) throw new Error(blocked);
      await work();
    });
  } finally {
    if (!cleaning()) await enterSession();
  }
}
