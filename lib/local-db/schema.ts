import type { Item } from "@/lib/types";

/**
 * A locally cached Item Master record. We reuse the app's Item shape and add
 * the sync bookkeeping columns GhostSync needs. `updatedAt` doubles as the
 * incremental-sync cursor source; `serverVersion` is the optimistic-concurrency
 * token for server-owned rows.
 */
export type LocalItemRecord = Item & {
  updatedAt?: string | null;
  serverVersion?: number;
  deletedAt?: string | null;
};

export type SyncDataset = "items" | "approvals" | "audit";

export type SyncMeta = {
  dataset: SyncDataset;
  /** Opaque cursor (ISO timestamp or sequence string) for incremental pulls. */
  lastCursor: string | null;
  lastSuccessfulSync: number | null;
  lastFullSync: number | null;
  schemaVersion: number;
  snapshotVersion: string | null;
  syncStatus: "idle" | "bootstrapping" | "syncing" | "ready" | "error";
  highWatermark: string | null;
};

export type PendingOperationStatus =
  | "queued"
  | "in_flight"
  | "acknowledged"
  | "conflict"
  | "failed";

export type PendingOperation = {
  operationId: string;
  entityType: string;
  recordId: string;
  operation: "create" | "update" | "delete";
  payload: unknown;
  baseVersion: number | null;
  createdAt: number;
  retryCount: number;
  status: PendingOperationStatus;
  lastError: string | null;
};

export type Tombstone = {
  /** Composite key: `${entityType}:${recordId}` */
  id: string;
  entityType: string;
  recordId: string;
  deletedAt: string;
};

export const LOCAL_DB_NAME = "stox_local";
export const LOCAL_SCHEMA_VERSION = 1;
