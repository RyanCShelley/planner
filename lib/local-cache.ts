// Persistent local cache for Supabase table snapshots (IndexedDB + fast synchronous memory mirror).
// Gives instant 0ms page switches and offline reads on spotty cell signal; scoped per user and cleared on sign-out.

export type TableCacheStorage = {
  readSync: <T>(key: string) => T[] | null;
  read: <T>(key: string) => Promise<T[] | null>;
  write: <T>(key: string, rows: T[]) => Promise<void>;
  clear: () => Promise<void>;
};

const DB_NAME = "helm-offline-v1";
const STORE_NAME = "snapshots";
const DB_VERSION = 1;

type SnapshotRecord = {
  key: string;
  rows: unknown[];
  savedAt: number;
};

let currentUserScope = "default";
const memCache = new Map<string, unknown[]>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function scopedKey(key: string): string {
  return `${currentUserScope}::${key}`;
}

function isCacheableKey(key: string): boolean {
  return Boolean(key) && !key.includes(":local:");
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

/** Scope cached table snapshots to the signed-in user so switching accounts never leaks cached data. */
export function setCacheUserScope(userId: string | null) {
  const next = userId || "default";
  if (next !== currentUserScope) {
    currentUserScope = next;
    memCache.clear();
  }
}

export const localTableCache: TableCacheStorage = {
  readSync<T>(key: string): T[] | null {
    if (!isCacheableKey(key)) return null;
    const hit = memCache.get(scopedKey(key));
    return hit ? (hit as T[]) : null;
  },

  async read<T>(key: string): Promise<T[] | null> {
    if (!isCacheableKey(key)) return null;
    const full = scopedKey(key);
    const hit = memCache.get(full);
    if (hit) return hit as T[];
    const idb = await openDb();
    if (!idb) return null;
    return new Promise<T[] | null>((resolve) => {
      try {
        const tx = idb.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(full);
        req.onsuccess = () => {
          const rec = req.result as SnapshotRecord | undefined;
          if (rec && Array.isArray(rec.rows)) {
            memCache.set(full, rec.rows);
            resolve(rec.rows as T[]);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },

  async write<T>(key: string, rows: T[]): Promise<void> {
    if (!isCacheableKey(key)) return;
    const full = scopedKey(key);
    memCache.set(full, rows);
    const idb = await openDb();
    if (!idb) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put({
          key: full,
          rows,
          savedAt: Date.now(),
        } satisfies SnapshotRecord);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  },

  async clear(): Promise<void> {
    memCache.clear();
    const idb = await openDb();
    if (!idb) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  },
};
