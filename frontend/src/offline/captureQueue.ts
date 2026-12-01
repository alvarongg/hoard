import { openDB, type IDBPDatabase } from "idb";

/**
 * Local queue of photos taken in batch-capture mode. They live in IndexedDB
 * (same `idb` setup as ./queue.ts, separate database so the operation queue
 * schema is untouched) until the user assigns each one to an item.
 */

const DB_NAME = "hoard-capture";
const STORE = "photos";

export interface CapturedPhoto {
  id: number;
  blob: Blob;
  createdAt: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;
const listeners = new Set<() => void>();

export function subscribeCaptures(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      },
    });
  }
  return dbPromise;
}

/** Reset the cached connection (test helper). */
export async function _resetCaptureDb(): Promise<void> {
  if (dbPromise) {
    try {
      (await dbPromise).close();
    } catch {
      /* ignore */
    }
    dbPromise = null;
  }
}

export async function addCapture(blob: Blob): Promise<CapturedPhoto> {
  const db = await getDb();
  const record = { blob, createdAt: Date.now() };
  const id = (await db.add(STORE, record)) as number;
  notify();
  return { ...record, id };
}

export async function listCaptures(): Promise<CapturedPhoto[]> {
  const db = await getDb();
  const all = (await db.getAll(STORE)) as CapturedPhoto[];
  return all.sort((a, b) => a.id - b.id);
}

export async function removeCapture(id: number): Promise<void> {
  const db = await getDb();
  await db.delete(STORE, id);
  notify();
}

export async function clearCaptures(): Promise<void> {
  const db = await getDb();
  await db.clear(STORE);
  notify();
}
