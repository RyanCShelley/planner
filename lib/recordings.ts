// Recordings waiting to be written down, kept on this device (IndexedDB) until they are. iOS closes home-screen apps
// whenever it likes, so memory alone would lose them. Every call is best effort: when storage is blocked the recorder
// still holds its own copy for as long as the page is open.

import { db } from "./data";
import type { Recording } from "./voice";

const STORE = "recordings";
type Row = { id: string; owner: string; place: string; type: string; at: number; audio: ArrayBuffer };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open("helm-recordings-v1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** One request in its own connection: iOS drops long-lived ones while the app is in the background. */
async function run<T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const work = (async () => {
    const idb = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = idb.transaction(STORE, mode);
        const req = ask(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } finally {
      idb.close();
    }
  })();
  // A stuck database must never hold up writing the words down.
  const slow = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
  return Promise.race([work.catch(() => null), slow]);
}

async function owner(): Promise<string> {
  const { data } = await db().auth.getSession();
  return data.session?.user.id ?? "";
}

export async function keepRecording(r: Recording): Promise<void> {
  try {
    const row: Row = { id: r.id, owner: await owner(), place: r.place, type: r.type, at: r.at, audio: await r.blob.arrayBuffer() };
    await run("readwrite", (s) => s.put(row));
  } catch {
    // Still in memory.
  }
}

export async function dropRecording(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
}

/** The signed-in person's recordings for one place, oldest first. */
export async function keptRecordings(place: string): Promise<Recording[]> {
  try {
    const mine = await owner();
    const rows = ((await run("readonly", (s) => s.getAll())) ?? []) as Row[];
    return rows.filter((r) => r.owner === mine && r.place === place).sort((a, b) => a.at - b.at)
      .map(({ id, type, at, audio }) => ({ id, place, type, at, blob: new Blob([audio], { type }) }));
  } catch {
    return [];
  }
}
