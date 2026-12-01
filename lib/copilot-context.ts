import { Item } from "./types";
import {
  analyzeRisks,
  calcBundleBreakSuggestions,
  calcCompetitorStats,
  calcMarginPct,
  calcReplenishment,
  findDuplicateBarcodes,
} from "./retail-math";

/**
 * The Copilot never sees the raw item master. It sees this compact digest,
 * computed by the deterministic engine, so every number it can quote is real.
 */

export type CopilotRecord = {
  id: string;
  name: string;
  barcode: string;
  category: string;
  stock: number | null;
  cost: number | null;
  price: number | null;
  gpPct: number | null;
  dailySales: number | null;
  daysOfCover: number | null;
  supplier: string | null;
  competitorMin: number | null;
  competitorGapPct: number | null;
  riskFlags: string[];
};

export type CopilotFacts = {
  itemCount: number;
  pricedCount: number;
  avgGpPct: number | null;
  inventoryValue: number;
  dailyRevenue: number;
  currency: "AED";
  risk: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    impact: number;
    byCategory: Record<string, number>;
  };
  topRisks: {
    severity: string;
    category: string;
    type: string;
    itemId: string;
    itemName: string;
    barcode: string;
    evidence: string;
    impact: number | null;
  }[];
  duplicates: { groups: number; sample: { barcode: string; names: string[] }[] };
  bundleBreak: {
    count: number;
    candidates: {
      itemId: string;
      itemName: string;
      pcsStock: number;
      outerStock: number;
      conversionFactor: number;
      bundlesToBreak: number;
      resultingPcsStock: number;
    }[];
  };
  competitor: {
    aboveLowest: number;
    items: {
      itemId: string;
      itemName: string;
      ourPrice: number | null;
      lowestCompetitor: string | null;
      lowestPrice: number | null;
      gapPct: number | null;
    }[];
  };
  replenishment: {
    needsOrder: number;
    items: {
      itemId: string;
      itemName: string;
      supplier: string | null;
      stock: number;
      daysOfCover: number | null;
      orderQty: number;
      unitCost: number | null;
    }[];
  };
  categories: { name: string; skus: number; stockValue: number; avgGpPct: number | null }[];
  recordsFrom: number;
};

const MAX_RECORDS = 60;
const RECORD_SCAN_LIMIT = 2000;

function round(n: number, dp = 2): number {
  return Math.round(n * 10 ** dp) / 10 ** dp;
}

export function describeRecord(record: CopilotRecord): string {
  const parts: string[] = [];
  parts.push(`Stock ${record.stock ?? "—"}`);
  parts.push(`Cost ${record.cost === null ? "—" : `AED ${record.cost.toFixed(2)}`}`);
  parts.push(`Price ${record.price === null ? "—" : `AED ${record.price.toFixed(2)}`}`);
  parts.push(`GP ${record.gpPct === null ? "—" : `${record.gpPct.toFixed(1)}%`}`);
  if (record.daysOfCover !== null) parts.push(`Cover ${record.daysOfCover.toFixed(1)}d`);
  if (record.competitorGapPct !== null) {
    parts.push(
      `Gap ${record.competitorGapPct > 0 ? "+" : ""}${record.competitorGapPct.toFixed(1)}% vs ${record.competitorMin === null ? "market" : `AED ${record.competitorMin.toFixed(2)}`}`
    );
  }
  return parts.join(" · ");
}

export function buildCopilotContext(items: Item[]): {
  facts: CopilotFacts;
  records: CopilotRecord[];
} {
  const risks = analyzeRisks(items, 10);
  const bundles = calcBundleBreakSuggestions(items);
  const duplicates = findDuplicateBarcodes(items);

  const riskFlagsByItem = new Map<string, string[]>();
  for (const risk of risks) {
    const list = riskFlagsByItem.get(risk.item.id) ?? [];
    list.push(`${risk.severity}: ${risk.type}`);
    riskFlagsByItem.set(risk.item.id, list);
  }

  let inventoryValue = 0;
  let dailyRevenue = 0;
  const gps: number[] = [];
  const categoryMap = new Map<string, { skus: number; stockValue: number; gps: number[] }>();
  const competitorItems: CopilotFacts["competitor"]["items"] = [];
  const replenishmentItems: CopilotFacts["replenishment"]["items"] = [];
  let aboveLowest = 0;
  let needsOrder = 0;

  const candidates: { score: number; record: CopilotRecord }[] = [];
  const scanLimit = Math.min(items.length, RECORD_SCAN_LIMIT);

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const stock = Math.max(0, item.stock ?? 0);
    if (item.cost && item.cost > 0) inventoryValue += stock * item.cost;
    if (item.price && item.dailySales) dailyRevenue += item.price * item.dailySales;

    const gp = calcMarginPct(item.cost, item.price);
    if (gp !== null) gps.push(gp);

    const cover = item.dailySales && item.dailySales > 0 ? stock / item.dailySales : null;

    const category = item.category.trim() || "Uncategorised";
    const entry = categoryMap.get(category) ?? { skus: 0, stockValue: 0, gps: [] };
    entry.skus += 1;
    if (item.cost && item.cost > 0) entry.stockValue += stock * item.cost;
    if (gp !== null) entry.gps.push(gp);
    categoryMap.set(category, entry);

    const competitor = calcCompetitorStats(item);
    if (competitor.gapPct !== null && competitor.gapPct > 0) aboveLowest += 1;

    const replenishment = calcReplenishment({
      stock: item.stock ?? 0,
      openPoQty: item.openPoQty ?? 0,
      dailySales: item.dailySales ?? 0,
      leadTimeDays: 3,
      safetyDays: 2,
      coverDays: 7,
      packSize: item.packSize ?? 1,
      moq: item.moq ?? 1,
    });
    if (replenishment.needsOrder) {
      needsOrder += 1;
      if (replenishmentItems.length < 12) {
        replenishmentItems.push({
          itemId: item.id,
          itemName: item.name,
          supplier: item.supplierName ?? null,
          stock: item.stock ?? 0,
          daysOfCover: replenishment.daysOfCover === null ? null : round(replenishment.daysOfCover, 1),
          orderQty: replenishment.orderQty,
          unitCost: item.cost,
        });
      }
    }

    if (competitorItems.length < 12 && competitor.gapPct !== null && competitor.gapPct > 0) {
      competitorItems.push({
        itemId: item.id,
        itemName: item.name,
        ourPrice: item.price,
        lowestCompetitor: competitor.minCompetitor,
        lowestPrice: competitor.min === null ? null : round(competitor.min, 2),
        gapPct: round(competitor.gapPct, 1),
      });
    }

    if (index < scanLimit) {
      const flags = riskFlagsByItem.get(item.id) ?? [];
      const record: CopilotRecord = {
        id: item.id,
        name: item.name,
        barcode: item.barcode,
        category,
        stock: item.stock ?? null,
        cost: item.cost ?? null,
        price: item.price ?? null,
        gpPct: gp === null ? null : round(gp, 1),
        dailySales: item.dailySales ?? null,
        daysOfCover: cover === null ? null : round(cover, 1),
        supplier: item.supplierName ?? null,
        competitorMin: competitor.min === null ? null : round(competitor.min, 2),
        competitorGapPct: competitor.gapPct === null ? null : round(competitor.gapPct, 1),
        riskFlags: flags,
      };
      const score =
        flags.length * 1000 +
        (replenishment.needsOrder ? 200 : 0) +
        (competitor.gapPct !== null && competitor.gapPct > 0 ? 120 : 0) +
        (gp !== null && gp < 0 ? 300 : 0) +
        Math.min(stock * (item.cost ?? 0), 100000);
      candidates.push({ score, record });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const records = candidates.slice(0, MAX_RECORDS).map((c) => c.record);

  const categories: CopilotFacts["categories"] = Array.from(categoryMap.entries())
    .map(([name, data]) => ({
      name,
      skus: data.skus,
      stockValue: round(data.stockValue, 2),
      avgGpPct:
        data.gps.length > 0 ? round(data.gps.reduce((a, b) => a + b, 0) / data.gps.length, 1) : null,
    }))
    .sort((a, b) => b.stockValue - a.stockValue)
    .slice(0, 12);

  const byCategory: Record<string, number> = {};
  for (const risk of risks) {
    byCategory[risk.category] = (byCategory[risk.category] ?? 0) + 1;
  }

  const facts: CopilotFacts = {
    itemCount: items.length,
    pricedCount: gps.length,
    avgGpPct: gps.length > 0 ? round(gps.reduce((a, b) => a + b, 0) / gps.length, 1) : null,
    inventoryValue: round(inventoryValue, 2),
    dailyRevenue: round(dailyRevenue, 2),
    currency: "AED",
    risk: {
      total: risks.length,
      critical: risks.filter((r) => r.severity === "Critical").length,
      high: risks.filter((r) => r.severity === "High").length,
      medium: risks.filter((r) => r.severity === "Medium").length,
      impact: round(risks.reduce((sum, r) => sum + (r.financialImpact ?? 0), 0), 2),
      byCategory,
    },
    topRisks: risks.slice(0, 15).map((r) => ({
      severity: r.severity,
      category: r.category,
      type: r.type,
      itemId: r.item.id,
      itemName: r.item.name,
      barcode: r.item.barcode,
      evidence: r.evidence,
      impact: r.financialImpact === null ? null : round(r.financialImpact, 2),
    })),
    duplicates: {
      groups: duplicates.size,
      sample: Array.from(duplicates.entries())
        .slice(0, 6)
        .map(([barcode, group]) => ({ barcode, names: group.map((g) => g.name) })),
    },
    bundleBreak: {
      count: bundles.length,
      candidates: bundles.slice(0, 8).map((b) => ({
        itemId: b.item.id,
        itemName: b.item.name,
        pcsStock: b.item.stock ?? 0,
        outerStock: b.item.outerStock ?? 0,
        conversionFactor: b.item.conversionFactor ?? 1,
        bundlesToBreak: b.bundlesToBreak,
        resultingPcsStock: b.resultingPcsStock,
      })),
    },
    competitor: { aboveLowest, items: competitorItems },
    replenishment: { needsOrder, items: replenishmentItems },
    categories,
    recordsFrom: scanLimit,
  };

  return { facts, records };
}
