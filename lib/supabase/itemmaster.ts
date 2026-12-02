import type { Item, PackagingUnit } from "@/lib/types";
import { getSupabase, isSupabaseConfigured } from "./client";

/**
 * Reads the live `public.itemmaster` table.
 *
 * This is the saved catalogue (item numbers, barcodes, cost/WAC, stock and the
 * shelf price incl. VAT as entered in Supabase), as opposed to the in-browser
 * workspace snapshot kept in `stox_items`. `product_group` is mapped to brand so
 * the catalogue can be filtered; there is no supplier column.
 */

export const ITEMMASTER_TABLE = "itemmaster";

const COLUMNS =
  "id,item_no,item_name,item_barcode,category,class,product_group,cost,wac,stock,unit,sales_inc_vat,updated_at";

const PAGE_SIZE = 1_000;
const MAX_PARALLEL_PAGES = 5;
const MAX_PAGES = 2_000;

/** The item master stores the shelf price VAT-inclusive. */
const SELLING_TAX_RATE = 5;

export type ItemMasterRow = {
  id: string | number;
  item_no: string | null;
  item_name: string | null;
  item_barcode: string | null;
  category: string | null;
  class: string | null;
  product_group: string | null;
  cost: number | string | null;
  wac: number | string | null;
  stock: number | string | null;
  unit: string | null;
  sales_inc_vat: number | string | null;
  updated_at: string | null;
};

const UNITS: PackagingUnit[] = ["PCS", "INNER", "OUTER", "KG", "BOX", "PACK"];

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeUnit(value: string | null): PackagingUnit {
  const upper = (value ?? "").trim().toUpperCase();
  if (!upper) return "PCS";
  const exact = UNITS.find((unit) => unit === upper);
  if (exact) return exact;
  const aliases: Record<string, PackagingUnit> = {
    EA: "PCS",
    EACH: "PCS",
    CTN: "BOX",
    CARTON: "BOX",
    PKT: "PACK",
    KGS: "KG",
    KILO: "KG",
    PCS: "PCS",
  };
  if (aliases[upper]) return aliases[upper];
  if (upper.includes("KG")) return "KG";
  if (upper.includes("BOX") || upper.includes("CTN")) return "BOX";
  if (upper.includes("PACK") || upper.includes("PKT")) return "PACK";
  if (upper.includes("OUTER")) return "OUTER";
  if (upper.includes("INNER")) return "INNER";
  return "PCS";
}

/** Maps one Supabase row to the app's Item shape. */
export function mapItemMasterRow(row: ItemMasterRow): Item {
  const barcode = (row.item_barcode ?? "").trim();
  const itemNumber = (row.item_no ?? "").trim();
  const name = (row.item_name ?? "").trim();
  const category = (row.category ?? "").trim() || (row.class ?? "").trim();
  const gross = toNumber(row.sales_inc_vat);

  return {
    id: `im-${row.id}`,
    itemNumber: itemNumber || undefined,
    barcode,
    name: name || itemNumber || "Unnamed item",
    brand: (row.product_group ?? "").trim() || undefined,
    category: category || "Uncategorised",
    baseUnit: normalizeUnit(row.unit),
    stock: toNumber(row.stock),
    cost: toNumber(row.cost),
    wac: toNumber(row.wac),
    // The app compares shelf price against cost, so store it ex-VAT.
    price: gross !== null && gross > 0 ? round2(gross / (1 + SELLING_TAX_RATE / 100)) : null,
    taxRate: SELLING_TAX_RATE,
  };
}

function describeError(error: { message?: string; code?: string; hint?: string | null }): string {
  const message = error.message ?? "Unknown Supabase error";
  if (
    error.code === "PGRST205" ||
    message.toLowerCase().includes("schema cache") ||
    message.toLowerCase().includes("does not exist")
  ) {
    return `The ${ITEMMASTER_TABLE} table is not readable: ${message}`;
  }
  if (
    error.code === "42501" ||
    message.toLowerCase().includes("row-level security") ||
    message.toLowerCase().includes("permission denied")
  ) {
    return `The publishable key cannot read ${ITEMMASTER_TABLE}. Run supabase/migrations/202612010001_itemmaster_read.sql to allow read access.`;
  }
  if (message.toLowerCase().includes("statement timeout") || message.toLowerCase().includes("canceling statement")) {
    return `Reading ${ITEMMASTER_TABLE} timed out. The app now avoids the slow row count; refresh the page to retry. If it persists, add an index on itemmaster(id) in Supabase.`;
  }
  return error.hint ? `${message} (${error.hint})` : message;
}

function requireClient() {
  if (!isSupabaseConfigured) {
    throw new Error(
      "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local, then restart the dev server."
    );
  }
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase client could not be created.");
  return supabase;
}

function newestTimestamp(rows: ItemMasterRow[], start: string | null = null): string | null {
  let newest = start;
  let newestTime = newest === null ? -Infinity : Date.parse(newest);
  for (const row of rows) {
    const stamp = row.updated_at;
    if (!stamp) continue;
    const time = Date.parse(stamp);
    if (!Number.isFinite(time)) continue;
    if (time > newestTime) {
      newest = stamp;
      newestTime = time;
    }
  }
  return newest;
}

export type ItemMasterLoad = {
  items: Item[];
  /** Row count reported by PostgREST, null when it could not be counted. */
  total: number | null;
  /** Newest `updated_at` seen: the cursor for incremental pulls. */
  since: string | null;
};

/**
 * Pages through the whole table so a 300k-row item master streams in. The first
 * page also asks for an exact count; the rest are read a few pages at a time
 * (305k rows is ~306 pages, which would take minutes one by one) and stitched
 * back together in page order.
 */
export async function fetchItemMasterCatalogue(
  onProgress?: (loaded: number, total: number | null) => void,
  onBatch?: (items: Item[]) => void
): Promise<ItemMasterLoad> {
  const supabase = requireClient();

  async function loadPage(page: number, withCount: boolean) {
    const from = page * PAGE_SIZE;
    const { data, error, count } = await supabase
      .from(ITEMMASTER_TABLE)
      .select(COLUMNS, withCount ? { count: "exact" } : {})
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(describeError(error));
    return { rows: (data ?? []) as unknown as ItemMasterRow[], count: count ?? null };
  }

  // Load the first page without an exact count first: requesting count=exact on a
  // 300k-row table can exceed Supabase's statement timeout and block the whole
  // load. The count is attempted separately below and is optional.
  const first = await loadPage(0, false);
  const rows: ItemMasterRow[] = [...first.rows];
  let loaded = rows.length;

  let total: number | null = null;
  try {
    const { count, error } = await supabase
      .from(ITEMMASTER_TABLE)
      .select("id", { count: "exact", head: true });
    if (!error) total = count ?? null;
  } catch {
    total = null;
  }
  onProgress?.(loaded, total);

  if (rows.length === PAGE_SIZE) {
    if (total === null) {
      // No count from PostgREST (or it timed out): walk pages in parallel until
      // a short page comes back, so we never depend on an aggregate count.
      const pages = new Map<number, ItemMasterRow[]>();
      let nextPage = 1;
      let done = false;
      const worker = async () => {
        while (!done && nextPage < MAX_PAGES) {
          const page = nextPage;
          nextPage += 1;
          const result = await loadPage(page, false);
          pages.set(page, result.rows);
          loaded += result.rows.length;
          onProgress?.(loaded, total);
          onBatch?.(result.rows.map(mapItemMasterRow));
          if (result.rows.length < PAGE_SIZE) done = true;
        }
      };
      await Promise.all(
        Array.from({ length: MAX_PARALLEL_PAGES }, worker)
      );
      for (let page = 1; page < MAX_PAGES; page += 1) {
        const pageRows = pages.get(page);
        if (!pageRows) break;
        rows.push(...pageRows);
        if (pageRows.length < PAGE_SIZE) break;
      }
    } else {
      const pageCount = Math.min(Math.ceil(total / PAGE_SIZE), MAX_PAGES);
      const pages = new Map<number, ItemMasterRow[]>();
      let nextPage = 1;
      const worker = async () => {
        while (nextPage < pageCount) {
          const page = nextPage;
          nextPage += 1;
          const result = await loadPage(page, false);
          pages.set(page, result.rows);
          loaded += result.rows.length;
          onProgress?.(loaded, total);
          onBatch?.(result.rows.map(mapItemMasterRow));
        }
      };
      await Promise.all(
        Array.from({ length: Math.max(1, Math.min(MAX_PARALLEL_PAGES, pageCount - 1)) }, worker)
      );
      for (let page = 1; page < pageCount; page += 1) {
        const pageRows = pages.get(page);
        if (pageRows) rows.push(...pageRows);
      }
    }
  }

  return { items: rows.map(mapItemMasterRow), total, since: newestTimestamp(rows) };
}

export type ItemMasterChanges = {
  rows: ItemMasterRow[];
  /** New cursor after these rows, null when nothing newer came back. */
  since: string | null;
};

/**
 * Reads only the rows whose `updated_at` is newer than `since` (inserts and
 * updates alike). Oldest-first, so the returned cursor can only move forward.
 */
export async function fetchItemMasterChanges(since: string): Promise<ItemMasterChanges> {
  const supabase = requireClient();
  const rows: ItemMasterRow[] = [];
  let cursor: string | null = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await supabase
      .from(ITEMMASTER_TABLE)
      .select(COLUMNS)
      .gt("updated_at", since)
      .order("updated_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(describeError(error));
    const pageRows = (data ?? []) as unknown as ItemMasterRow[];
    rows.push(...pageRows);
    cursor = newestTimestamp(pageRows, cursor);
    if (pageRows.length < PAGE_SIZE) break;
  }

  return { rows, since: cursor };
}

/** Cheap probe: how many rows the publishable key can see right now. */
export async function countItemMasterRows(): Promise<number | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = getSupabase();
  if (!supabase) return null;
  const { count, error } = await supabase
    .from(ITEMMASTER_TABLE)
    .select("id", { count: "exact", head: true });
  if (error) return null;
  return count ?? null;
}
