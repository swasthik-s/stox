import { getLocalDb } from "../dexie";
import type { LocalItemRecord } from "../schema";

export const itemsRepository = {
  async bulkUpsert(records: LocalItemRecord[]): Promise<void> {
    if (records.length === 0) return;
    const db = getLocalDb();
    await db.items.bulkPut(records);
  },

  async getById(id: string): Promise<LocalItemRecord | undefined> {
    return getLocalDb().items.get(id);
  },

  async count(): Promise<number> {
    return getLocalDb().items.count();
  },

  async all(limit?: number): Promise<LocalItemRecord[]> {
    const db = getLocalDb();
    if (limit === undefined) return db.items.toArray();
    return db.items.limit(limit).toArray();
  },

  async search(query: string, limit = 50): Promise<LocalItemRecord[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const db = getLocalDb();
    // Indexed lookup by barcode first, then a bounded scan for name/category.
    const byBarcode = await db.items.where("barcode").equals(q).limit(limit).toArray();
    if (byBarcode.length >= limit) return byBarcode;
    const seen = new Set(byBarcode.map((r) => r.id));
    const rest: LocalItemRecord[] = [];
    await db.items
      .filter((r) => {
        if (seen.has(r.id)) return false;
        const hay = `${r.name} ${r.itemNumber ?? ""} ${r.category} ${r.brand ?? ""}`.toLowerCase();
        return hay.includes(q);
      })
      .limit(limit - byBarcode.length)
      .each((r) => rest.push(r));
    return [...byBarcode, ...rest];
  },

  async remove(id: string): Promise<void> {
    await getLocalDb().items.delete(id);
  },

  async clear(): Promise<void> {
    await getLocalDb().items.clear();
  },
};
