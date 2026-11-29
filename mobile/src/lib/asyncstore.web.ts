/**
 * Key-value storage for the web app (the iPhone home-screen app), with AsyncStorage's interface.
 *
 * AsyncStorage on the web uses localStorage, which Safari caps at about 5 MB per site; the app's caches (a year
 * of results for the predictions, published forecasts, match reports) reached 4.5 MB in a couple of minutes of
 * normal use, so on an iPhone saving would start failing. IndexedDB has room for far more. Anything saved in
 * localStorage by an earlier web build is moved across once. The browser is asked to keep the data
 * (persistent storage); an app added to the iPhone home screen isn't subject to Safari's 7-day clean-up anyway.
 * If IndexedDB is unavailable (some private-browsing modes), localStorage is used as before.
 */
const DB_NAME = 'mksports';
const STORE = 'kv';
const MIGRATED = '__mk_migrated_from_localstorage';

type Backend = {
  get(k: string): Promise<string | null>;
  set(entries: [string, string][]): Promise<void>;
  remove(keys: string[]): Promise<void>;
  keys(): Promise<string[]>;
  clear(): Promise<void>;
};

const local: Backend = {
  get: async (k) => window.localStorage.getItem(k),
  set: async (entries) => entries.forEach(([k, v]) => window.localStorage.setItem(k, v)),
  remove: async (keys) => keys.forEach((k) => window.localStorage.removeItem(k)),
  keys: async () => Object.keys(window.localStorage),
  clear: async () => window.localStorage.clear(),
};

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function idb(db: IDBDatabase): Backend {
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const r = fn(tx.objectStore(STORE));
      let out: T | undefined;
      if (r) r.onsuccess = () => (out = r.result);
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  return {
    get: async (k) => ((await run<string | undefined>('readonly', (s) => s.get(k))) ?? null) as string | null,
    set: async (entries) => void (await run('readwrite', (s) => void entries.forEach(([k, v]) => s.put(v, k)))),
    remove: async (keys) => void (await run('readwrite', (s) => void keys.forEach((k) => s.delete(k)))),
    keys: async () => ((await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) ?? []).map(String),
    clear: async () => void (await run('readwrite', (s) => s.clear())),
  };
}

async function openBackend(): Promise<Backend> {
  try {
    if (typeof indexedDB === 'undefined') return local;
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    const db = await req(open);
    const b = idb(db);
    // move anything an earlier web build left in localStorage (once)
    try {
      if (!(await b.get(MIGRATED))) {
        const entries = Object.keys(window.localStorage).map((k) => [k, window.localStorage.getItem(k) ?? ''] as [string, string]);
        await b.set([...entries, [MIGRATED, '1']]);
        entries.forEach(([k]) => window.localStorage.removeItem(k));
      }
    } catch {
      // nothing to move, or localStorage blocked
    }
    navigator.storage?.persist?.().catch(() => undefined);
    return b;
  } catch {
    return local;
  }
}

let backend: Promise<Backend> | null = null;
const b = () => (backend ??= openBackend());

const AsyncStore = {
  getItem: async (k: string) => (await b()).get(k),
  setItem: async (k: string, v: string) => (await b()).set([[k, v]]),
  removeItem: async (k: string) => (await b()).remove([k]),
  multiGet: async (keys: readonly string[]) => {
    const s = await b();
    return Promise.all(keys.map(async (k) => [k, await s.get(k)] as [string, string | null]));
  },
  multiSet: async (pairs: readonly (readonly [string, string])[]) => (await b()).set(pairs.map(([k, v]) => [k, v])),
  multiRemove: async (keys: readonly string[]) => (await b()).remove([...keys]),
  getAllKeys: async () => (await (await b()).keys()).filter((k) => k !== MIGRATED),
  clear: async () => (await b()).clear(),
};

export default AsyncStore;
