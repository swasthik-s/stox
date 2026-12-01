import { ImportFileType, Item } from "./types";
import { runBatches, type BatchProgress } from "./batch-jobs";

export function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell.replace(/\r$/, ""));
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += c;
    }
  }

  if (quoted) {
    throw new Error("Unclosed quote in CSV");
  }
  row.push(cell.replace(/\r$/, ""));
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}

function normalizeHeader(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseNum(v: string | undefined): number | null {
  if (!v?.trim()) return null;
  const n = Number(v.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

export function parseItemMasterCsv(text: string): {
  items: Item[];
  rejectedCount: number;
} {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error("The CSV has no product rows.");
  }

  const headers = rows[0].map(normalizeHeader);
  const find = (...keys: string[]) => headers.findIndex((h) => keys.includes(h));

  const b = find("barcode", "itembarcode", "ean", "upc", "gtin");
  const n = find("itemname", "name", "description", "productname");
  const itemNo = find("itemnumber", "itemcode", "sku", "code");
  const brand = find("brand", "manufacturer");
  const c = find("category", "department", "group");
  const s = find("stock", "systemqty", "qty", "quantity", "onhand");
  const co = find("cost", "unitcost", "averagecost", "avgcost", "wac");
  const p = find("sellingprice", "saleprice", "retailprice", "price");
  const ds = find("dailysales", "avgsales", "velocity", "salesperday");
  const pk = find("packsize", "casepack", "pack", "conversion");
  const sup = find("supplier", "suppliername", "vendor");

  if (b < 0 || n < 0) {
    throw new Error("Required columns not found. Need Barcode and Item Name.");
  }

  let rejectedCount = 0;
  const items: Item[] = [];

  rows.slice(1).forEach((r, idx) => {
    const barcode = String(r[b] ?? "").trim();
    const name = String(r[n] ?? "").trim();
    if (!barcode && !name) {
      rejectedCount++;
      return;
    }
    const cost = co < 0 ? null : parseNum(r[co]);
    items.push({
      id: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      itemNumber: itemNo < 0 ? undefined : String(r[itemNo] ?? "").trim() || undefined,
      barcode,
      name,
      brand: brand < 0 ? undefined : String(r[brand] ?? "").trim() || undefined,
      category: c < 0 ? "" : String(r[c] ?? "").trim(),
      baseUnit: "PCS",
      stock: s < 0 ? null : parseNum(r[s]),
      cost,
      wac: cost,
      price: p < 0 ? null : parseNum(r[p]),
      dailySales: ds < 0 ? null : parseNum(r[ds]),
      packSize: pk < 0 ? 1 : parseNum(r[pk]) ?? 1,
      supplierName: sup < 0 ? undefined : String(r[sup] ?? "").trim() || undefined,
    });
  });

  return { items, rejectedCount };
}

export function mergeSupplementalCsv(
  existing: Item[],
  fileType: Exclude<ImportFileType, "item_master">,
  text: string
): { updatedItems: Item[]; matched: number; unmatched: number } {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error("The CSV has no data rows.");
  }
  const headers = rows[0].map(normalizeHeader);
  const find = (...keys: string[]) => headers.findIndex((h) => keys.includes(h));

  const bIdx = find("barcode", "itembarcode", "ean", "upc", "gtin");
  if (bIdx < 0) throw new Error("Barcode column is required to match items.");

  const byBarcode = new Map<string, Item>();
  existing.forEach((i) => {
    if (i.barcode.trim()) byBarcode.set(i.barcode.trim(), { ...i });
  });

  let matched = 0;
  let unmatched = 0;

  for (const r of rows.slice(1)) {
    const barcode = String(r[bIdx] ?? "").trim();
    const target = byBarcode.get(barcode);
    if (!target) {
      unmatched++;
      continue;
    }
    matched++;

    if (fileType === "sales_report") {
      const ds = find("dailysales", "avgsales", "velocity");
      const s7 = find("sales7d", "7days", "qty7d");
      const s30 = find("sales30d", "30days", "qty30d");
      const s90 = find("sales90d", "90days", "qty90d");
      if (ds >= 0) target.dailySales = parseNum(r[ds]);
      if (s7 >= 0) target.sales7d = parseNum(r[s7]);
      if (s30 >= 0) target.sales30d = parseNum(r[s30]);
      if (s90 >= 0) target.sales90d = parseNum(r[s90]);
      if (target.dailySales == null && target.sales30d != null) {
        target.dailySales = Number((target.sales30d / 30).toFixed(2));
      }
    } else if (fileType === "stock_report") {
      const s = find("stock", "qty", "onhand");
      const os = find("outerstock", "outerqty", "cartons");
      const exp = find("expirydays", "daysleft");
      if (s >= 0) target.stock = parseNum(r[s]);
      if (os >= 0) target.outerStock = parseNum(r[os]);
      if (exp >= 0) target.expiryDays = parseNum(r[exp]);
    } else if (fileType === "competitor_survey") {
      const compIdx = find("competitor", "store", "retailer");
      const priceIdx = find("price", "competitorprice", "observedprice");
      const comp = compIdx >= 0 ? String(r[compIdx] ?? "").trim() : "Competitor";
      const price = priceIdx >= 0 ? parseNum(r[priceIdx]) : null;
      if (comp && price !== null && price > 0) {
        target.competitorPrices = { ...(target.competitorPrices ?? {}), [comp]: price };
      }
    } else if (fileType === "supplier_info") {
      const supIdx = find("supplier", "suppliername", "vendor");
      const moqIdx = find("moq", "minorder");
      const poIdx = find("openpo", "incoming", "openpoqty");
      if (supIdx >= 0) target.supplierName = String(r[supIdx] ?? "").trim();
      if (moqIdx >= 0) target.moq = parseNum(r[moqIdx]);
      if (poIdx >= 0) target.openPoQty = parseNum(r[poIdx]);
    }

    byBarcode.set(barcode, target);
  }

  return {
    updatedItems: existing.map((i) => byBarcode.get(i.barcode.trim()) ?? i),
    matched,
    unmatched,
  };
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
): void {
  const escape = (v: string | number | null | undefined) =>
    '"' + String(v ?? "").replaceAll('"', '""') + '"';

  const lines = [
    headers.map(escape).join(","),
    ...rows.map((r) => r.map(escape).join(",")),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Builds and downloads a CSV in chunks. Unlike downloadCsv, this never holds a
 * 300k-row array of arrays in memory and reports progress between batches.
 */
export async function downloadCsvBatched(
  filename: string,
  headers: string[],
  rowCount: number,
  rowAt: (index: number) => (string | number | null | undefined)[],
  options: {
    chunkSize?: number;
    signal?: AbortSignal;
    onProgress?: (progress: BatchProgress) => void;
  } = {}
): Promise<void> {
  const escape = (v: string | number | null | undefined) =>
    '"' + String(v ?? "").replaceAll('"', '""') + '"';

  const parts: string[] = [headers.map(escape).join(",")];

  await runBatches(
    rowCount,
    (start, end) => {
      const lines: string[] = [];
      for (let index = start; index < end; index += 1) {
        lines.push(rowAt(index).map(escape).join(","));
      }
      parts.push(lines.join("\n"));
    },
    {
      chunkSize: options.chunkSize ?? 5000,
      signal: options.signal,
      onProgress: options.onProgress,
    }
  );

  const blob = new Blob([parts.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
