"use client";

import type { Item } from "@/lib/types";

/**
 * Local snapshot of the shared catalogue, kept in IndexedDB.
 *
 * The app opens from this snapshot, so it is already in sync before the first
 * network request. A cheap "did anything change?" check then runs in the
 * background, and only a real change triggers reading rows from Supabase.
 */

export type CatalogueSnapshot = {
  items: Item[];
  /** Server row count the snapshot was taken from. */
  total: number | null;
  /** The `updated_at` cursor the snapshot is up to date to. */
  since: string | null;
  savedAt: number;
};

const DB_NAME = "stox-catalogue";
const STORE_NAME = "snapshot";
const SNAPSHOT_KEY = "items";
const DB_VERSION = 1;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * The saved snapshot, or null on a first visit, in a private window, or when
 * the browser refuses IndexedDB.
 */
export async function readCatalogueSnapshot(): Promise<CatalogueSnapshot | null> {
  const db = await openDatabase();
  if (!db) return null;
  try {
    const saved = await new Promise<unknown>((resolve) => {
      const request = db
        .transaction(STORE_NAME, "readonly")
        .objectStore(STORE_NAME)
        .get(SNAPSHOT_KEY);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    });
    if (!saved || typeof saved !== "object") return null;
    const snapshot = saved as Partial<CatalogueSnapshot>;
    if (!Array.isArray(snapshot.items) || snapshot.items.length === 0) return null;
    return {
      items: snapshot.items,
      total: typeof snapshot.total === "number" ? snapshot.total : null,
      since: typeof snapshot.since === "string" ? snapshot.since : null,
      savedAt: typeof snapshot.savedAt === "number" ? snapshot.savedAt : 0,
    };
  } catch {
    return null;
  } finally {
    db.close();
  }
}

/** Saves the snapshot; a quota error simply keeps the previous one. */
export async function writeCatalogueSnapshot(
  snapshot: CatalogueSnapshot
): Promise<void> {
  if (snapshot.items.length === 0) return;
  const db = await openDatabase();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(snapshot, SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Storage is unavailable or full: the live sync still works without it.
  } finally {
    db.close();
  }
}
