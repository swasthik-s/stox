import { getLocalDb } from "../dexie";
import type { SyncDataset, SyncMeta } from "../schema";

export const syncMetaRepository = {
  async get(dataset: SyncDataset): Promise<SyncMeta | undefined> {
    return getLocalDb().syncMeta.get(dataset);
  },

  async set(dataset: SyncDataset, patch: Partial<Omit<SyncMeta, "dataset">>): Promise<void> {
    const db = getLocalDb();
    const existing = await db.syncMeta.get(dataset);
    const next: SyncMeta = {
      dataset,
      lastCursor: patch.lastCursor ?? existing?.lastCursor ?? null,
      lastSuccessfulSync: patch.lastSuccessfulSync ?? existing?.lastSuccessfulSync ?? null,
      lastFullSync: patch.lastFullSync ?? existing?.lastFullSync ?? null,
      schemaVersion: patch.schemaVersion ?? existing?.schemaVersion ?? 1,
      snapshotVersion: patch.snapshotVersion ?? existing?.snapshotVersion ?? null,
      syncStatus: patch.syncStatus ?? existing?.syncStatus ?? "idle",
      highWatermark: patch.highWatermark ?? existing?.highWatermark ?? null,
    };
    await db.syncMeta.put(next);
  },

  async all(): Promise<SyncMeta[]> {
    return getLocalDb().syncMeta.toArray();
  },
};
