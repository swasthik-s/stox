import Dexie, { type Table } from "dexie";
import {
  LOCAL_DB_NAME,
  LOCAL_SCHEMA_VERSION,
  type LocalItemRecord,
  type PendingOperation,
  type SyncMeta,
  type Tombstone,
} from "./schema";

/**
 * The single IndexedDB replica used by GhostSync. Every module reads through
 * the repositories in `./repositories/*`, never through raw Dexie tables.
 */
export class StoxLocalDb extends Dexie {
  items!: Table<LocalItemRecord, string>;
  syncMeta!: Table<SyncMeta, SyncMeta["dataset"]>;
  pendingOps!: Table<PendingOperation, string>;
  deletedRecords!: Table<Tombstone, string>;

  constructor() {
    super(LOCAL_DB_NAME);
    // Version 1: initial GhostSync schema. Future versions add migrations
    // via `.version(n).stores(...).upgrade(...)` without dropping data.
    this.version(LOCAL_SCHEMA_VERSION).stores({
      items: "id, barcode, itemNumber, category, brand, updatedAt",
      syncMeta: "dataset",
      pendingOps: "operationId, entityType, recordId, status, createdAt",
      deletedRecords: "id, entityType, recordId, deletedAt",
    });
  }
}

let dbInstance: StoxLocalDb | null = null;

/** Lazily create (and cache) the database. Safe to call from the browser only. */
export function getLocalDb(): StoxLocalDb {
  if (typeof window === "undefined") {
    throw new Error("StoxLocalDb is only available in the browser.");
  }
  if (!dbInstance) dbInstance = new StoxLocalDb();
  return dbInstance;
}

/** Test hook: replace the singleton (used by tests). */
export function setLocalDbForTesting(db: StoxLocalDb | null): void {
  dbInstance = db;
}
