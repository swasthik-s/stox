import { getLocalDb } from "../dexie";
import type { PendingOperation, PendingOperationStatus } from "../schema";

export const pendingOpsRepository = {
  async enqueue(op: PendingOperation): Promise<void> {
    await getLocalDb().pendingOps.put(op);
  },

  async list(status?: PendingOperationStatus): Promise<PendingOperation[]> {
    const db = getLocalDb();
    if (status) return db.pendingOps.where("status").equals(status).toArray();
    return db.pendingOps.toArray();
  },

  async get(operationId: string): Promise<PendingOperation | undefined> {
    return getLocalDb().pendingOps.get(operationId);
  },

  async markStatus(
    operationId: string,
    status: PendingOperationStatus,
    lastError: string | null = null
  ): Promise<void> {
    await getLocalDb().pendingOps.update(operationId, { status, lastError });
  },

  async incrementRetry(operationId: string): Promise<void> {
    const db = getLocalDb();
    const op = await db.pendingOps.get(operationId);
    if (!op) return;
    await db.pendingOps.update(operationId, { retryCount: op.retryCount + 1 });
  },

  async remove(operationId: string): Promise<void> {
    await getLocalDb().pendingOps.delete(operationId);
  },

  async count(status?: PendingOperationStatus): Promise<number> {
    const db = getLocalDb();
    if (status) return db.pendingOps.where("status").equals(status).count();
    return db.pendingOps.count();
  },

  async clear(): Promise<void> {
    await getLocalDb().pendingOps.clear();
  },
};
