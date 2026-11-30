import { openDB, type IDBPDatabase } from "idb";
import type {
  PersistedClient,
  Persister,
} from "@tanstack/react-query-persist-client";

const DB_NAME = "hoard-query-cache";
const STORE = "cache";
const KEY = "react-query";

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore(STORE);
      },
    });
  }
  return dbPromise;
}

/** Reset the cached connection (test helper). */
export async function _resetPersisterDb(): Promise<void> {
  if (dbPromise) {
    try {
      (await dbPromise).close();
    } catch {
      /* ignore */
    }
    dbPromise = null;
  }
}

/** React Query persister backed by IndexedDB (via idb). */
export function createIdbPersister(): Persister {
  return {
    persistClient: async (client: PersistedClient) => {
      const db = await getDb();
      await db.put(STORE, client, KEY);
    },
    restoreClient: async () => {
      const db = await getDb();
      return (await db.get(STORE, KEY)) as PersistedClient | undefined;
    },
    removeClient: async () => {
      const db = await getDb();
      await db.delete(STORE, KEY);
    },
  };
}
