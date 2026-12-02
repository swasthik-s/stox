"use client";

import { getLocalDb } from "@/lib/local-db/dexie";
import { syncMetaRepository } from "@/lib/local-db/repositories/sync-meta";
import { itemsRepository } from "@/lib/local-db/repositories/items";
import { tombstonesRepository } from "@/lib/local-db/repositories/tombstones";
import { fetchItemMasterCatalogue, fetchItemMasterChanges, mapItemMasterRow } from "@/lib/supabase/itemmaster";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import type { LocalItemRecord, SyncDataset } from "@/lib/local-db/schema";

export type GhostSyncStatus = {
  initialized: boolean;
  running: boolean;
  datasets: Record<string, { ready: boolean; cursor: string | null; count: number }>;
};

type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;
function notify(): void {
  version += 1;
  for (const l of listeners) l();
}
export function subscribeGhostSync(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function getGhostSyncVersion(): number {
  return version;
}

let initialized = false;
let running = false;
let initPromise: Promise<void> | null = null;

async function ensureMeta(dataset: SyncDataset): Promise<void> {
  const existing = await syncMetaRepository.get(dataset);
  if (!existing) {
    await syncMetaRepository.set(dataset, {
      lastCursor: null,
      lastSuccessfulSync: null,
      lastFullSync: null,
      schemaVersion: 1,
      snapshotVersion: null,
      syncStatus: "idle",
      highWatermark: null,
    });
  }
}

export const ghostSync = {
  async initialize(): Promise<void> {
    if (initialized) return;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      if (typeof window === "undefined") return;
      getLocalDb(); // opens IndexedDB
      await ensureMeta("items");
      await ensureMeta("approvals");
      await ensureMeta("audit");
      initialized = true;
      notify();
    })();
    return initPromise;
  },

  isInitialized(): boolean {
    return initialized;
  },

  async start(): Promise<void> {
    if (!initialized) await this.initialize();
    running = true;
    notify();
    // Kick an initial reconciliation for the item master.
    void this.pull("items");
  },

  stop(): void {
    running = false;
    notify();
  },

  isRunning(): boolean {
    return running;
  },

  async isDatasetReady(dataset: SyncDataset): Promise<boolean> {
    if (dataset === "items") {
      const count = await itemsRepository.count();
      return count > 0;
    }
    const meta = await syncMetaRepository.get(dataset);
    return meta?.syncStatus === "ready";
  },

  /**
   * Pulls the item master into the local replica. Uses the stored cursor for an
   * incremental pull when available; otherwise performs a full bootstrap in
   * batches. Advances the cursor only after a successful local commit.
   */
  async pull(dataset: SyncDataset): Promise<void> {
    if (dataset !== "items") return; // other datasets not yet wired
    if (!isSupabaseConfigured) return;
    if (!initialized) await this.initialize();

    const meta = await syncMetaRepository.get("items");
    await syncMetaRepository.set("items", { syncStatus: "syncing" });
    notify();

    try {
      const cursor = meta?.lastCursor ?? null;
      if (!cursor) {
        // Full bootstrap.
        const { items, since } = await fetchItemMasterCatalogue();
        const records: LocalItemRecord[] = items.map((it) => ({
          ...it,
          updatedAt: since,
          serverVersion: 1,
        }));
        await itemsRepository.bulkUpsert(records);
        await syncMetaRepository.set("items", {
          lastCursor: since,
          lastSuccessfulSync: Date.now(),
          lastFullSync: Date.now(),
          syncStatus: "ready",
          highWatermark: since,
        });
      } else {
        // Incremental pull.
        const { rows, since: newCursor } = await fetchItemMasterChanges(cursor);
        if (rows.length > 0) {
          const records: LocalItemRecord[] = rows.map((r) => {
            const it = mapItemMasterRow(r);
            return { ...it, updatedAt: r.updated_at, serverVersion: 1 };
          });
          // Apply tombstones for deleted rows is handled by the server sending
          // an operation marker; here we upsert present rows.
          await itemsRepository.bulkUpsert(records);
        }
        const finalCursor = newCursor ?? cursor;
        await syncMetaRepository.set("items", {
          lastCursor: finalCursor,
          lastSuccessfulSync: Date.now(),
          syncStatus: "ready",
          highWatermark: finalCursor,
        });
      }
    } catch (err) {
      await syncMetaRepository.set("items", { syncStatus: "error" });
      throw err;
    } finally {
      notify();
    }
  },

  async push(): Promise<void> {
    // Two-way push is implemented in a later phase; surface as no-op for now.
  },

  async reconcile(): Promise<void> {
    await this.pull("items");
  },

  getStatus(): GhostSyncStatus {
    // Synchronous snapshot; counts are read lazily elsewhere.
    return {
      initialized,
      running,
      datasets: {},
    };
  },
};

// Re-export for convenience
export { tombstonesRepository };
