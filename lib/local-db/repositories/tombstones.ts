import { getLocalDb } from "../dexie";
import type { Tombstone } from "../schema";

export const tombstonesRepository = {
  async add(tombstone: Tombstone): Promise<void> {
    await getLocalDb().deletedRecords.put(tombstone);
  },

  async has(entityType: string, recordId: string): Promise<boolean> {
    return (await getLocalDb().deletedRecords.get(`${entityType}:${recordId}`)) !== undefined;
  },

  async list(entityType?: string): Promise<Tombstone[]> {
    const db = getLocalDb();
    if (entityType) return db.deletedRecords.where("entityType").equals(entityType).toArray();
    return db.deletedRecords.toArray();
  },

  async remove(id: string): Promise<void> {
    await getLocalDb().deletedRecords.delete(id);
  },
};
