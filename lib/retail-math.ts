import { Item, PricingStrategy, RiskRecord, RoundingRule } from "./types";
import { BundleBreakSuggestion } from "./types-helpers";

export type { BundleBreakSuggestion };

export function formatMoney(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `AED ${n.toFixed(2)}`;
}

export function calcMarginPct(cost: number | null, price: number | null): number | null {
  if (cost === null || price === null || price <= 0) return null;
  return ((price - cost) / price) * 100;
}

export function applyRounding(value: number, rule: RoundingRule): number {
  if (!Number.isFinite(value) || value <= 0) return value;
  switch (rule) {
    case "0.25":
      return Math.ceil(value * 4) / 4;
    case "0.50":
      return Math.ceil(value * 2) / 2;
    case "0.95": {
      const whole = Math.floor(value);
      const candidate = whole + 0.95;
      return candidate >= value ? candidate : whole + 1.95;
    }
    case "0.99": {
      const whole = Math.floor(value);
      const candidate = whole + 0.99;
      return candidate >= value ? candidate : whole + 1.99;
    }
    default:
      return Math.round(value * 100) / 100;
  }
}

export type PriceGuardrail = "none" | "min_gp" | "max_gp" | "competitor_floor" | "change_cap";

export const STRATEGY_LABEL: Record<PricingStrategy, string> = {
  margin: "Target margin",
  match_min: "Match lowest competitor",
  undercut: "Undercut competitor",
  premium: "Premium over competitor",
  hold: "Hold shelf price",
};

/**
 * Recommended shelf price for one item.
 *
 * Four things decide the result, in this order: the strategy (margin target or
 * a competitor position), the minimum-GP floor, the maximum-GP ceiling, and the
 * per-item change guardrail. Every step that moves the number is reported back
 * in `explanation` and `guardrail`, so the Repricer can show why.
 */
export function calcProposedPrice(params: {
  cost: number | null;
  targetMarginPct: number;
  minMarginPct: number;
  maxMarginPct?: number;
  rounding: RoundingRule;
  competitorMin?: number | null;
  isKvi?: boolean;
  strategy?: PricingStrategy;
  undercutPct?: number;
  currentPrice?: number | null;
  maxChangePct?: number;
}): {
  price: number | null;
  gpPct: number | null;
  explanation: string;
  guardrail: PriceGuardrail;
  strategy: PricingStrategy;
} {
  const {
    cost,
    targetMarginPct,
    minMarginPct,
    maxMarginPct = 70,
    rounding,
    competitorMin,
    isKvi,
  } = params;
  const strategy: PricingStrategy = params.strategy ?? (isKvi ? "match_min" : "margin");

  if (cost === null || cost <= 0) {
    return {
      price: null,
      gpPct: null,
      explanation: "Missing valid unit cost.",
      guardrail: "none",
      strategy,
    };
  }

  const clampedTarget = Math.min(maxMarginPct, Math.max(minMarginPct, targetMarginPct));
  const minAllowed = minMarginPct >= 100 ? cost : cost / (1 - minMarginPct / 100);
  const maxAllowed = maxMarginPct >= 100 ? cost : cost / (1 - maxMarginPct / 100);
  const competitor =
    competitorMin !== null && competitorMin !== undefined && competitorMin > 0 ? competitorMin : null;
  const undercut = Math.max(0, params.undercutPct ?? 2);

  let raw = cost / (1 - clampedTarget / 100);
  let guardrail: PriceGuardrail = "none";
  // Highest price the competitive strategy allows, once one has been applied.
  let competitorCap: number | null = null;
  const notes: string[] = [];

  switch (strategy) {
    case "match_min":
      if (competitor) {
        raw = competitor;
        competitorCap = competitor;
        notes.push(`matched ${formatMoney(competitor)}`);
      } else {
        notes.push("no competitor price, held at target margin");
      }
      break;
    case "undercut":
      if (competitor) {
        raw = competitor * (1 - undercut / 100);
        competitorCap = raw;
        notes.push(`${undercut}% under ${formatMoney(competitor)}`);
      } else {
        notes.push("no competitor price, held at target margin");
      }
      break;
    case "premium":
      if (competitor) {
        raw = competitor * (1 + undercut / 100);
        notes.push(`${undercut}% above ${formatMoney(competitor)}`);
      } else {
        notes.push("no competitor price, held at target margin");
      }
      break;
    case "hold":
      raw = params.currentPrice && params.currentPrice > 0 ? params.currentPrice : raw;
      notes.push("held at current shelf price");
      break;
    default:
      notes.push(`target ${clampedTarget.toFixed(1)}% GP`);
      if (isKvi && competitor) {
        if (competitor >= minAllowed) {
          raw = Math.min(raw, competitor);
          competitorCap = competitor;
          notes.push("KVI capped at lowest competitor");
        } else {
          guardrail = "competitor_floor";
          notes.push(`${formatMoney(competitor)} is below the ${minMarginPct}% floor`);
        }
      }
  }

  if (raw < minAllowed) {
    raw = minAllowed;
    if (guardrail === "none") guardrail = "min_gp";
    notes.push(`floor ${minMarginPct}% GP`);
  } else if (raw > maxAllowed) {
    raw = maxAllowed;
    if (guardrail === "none") guardrail = "max_gp";
    notes.push(`cap ${maxMarginPct}% GP`);
  }

  const changeCap = params.maxChangePct ?? 0;
  const current = params.currentPrice ?? null;
  if (changeCap > 0 && current !== null && current > 0) {
    const low = current * (1 - changeCap / 100);
    const high = current * (1 + changeCap / 100);
    if (raw < low) {
      raw = low;
      guardrail = "change_cap";
      notes.push(`limited to −${changeCap}% vs shelf price`);
    } else if (raw > high) {
      raw = high;
      guardrail = "change_cap";
      notes.push(`limited to +${changeCap}% vs shelf price`);
    }
  }

  // Price-point rounding must never break a competitive cap or the change
  // guardrail: .95/.99 rounding rounds up, so fall back to the exact figure
  // when the price point would overshoot the ceiling.
  let rounded = applyRounding(raw, rounding);
  const competitiveCeiling = competitorCap ?? Infinity;
  const changeCeiling =
    changeCap > 0 && current !== null && current > 0 ? current * (1 + changeCap / 100) : Infinity;
  const ceiling = Math.min(competitiveCeiling, changeCeiling);
  if (Number.isFinite(ceiling) && rounded > ceiling) {
    rounded = applyRounding(Math.min(raw, ceiling), "none");
    notes.push("price point trimmed to stay inside the cap");
  }

  return {
    price: rounded,
    gpPct: calcMarginPct(cost, rounded),
    explanation: `${STRATEGY_LABEL[strategy]} · ${notes.join("; ")}.`,
    guardrail,
    strategy,
  };
}

export function calcCompetitorStats(item: Item): {
  avg: number | null;
  min: number | null;
  minCompetitor: string | null;
  gapPct: number | null;
  priceIndex: number | null;
} {
  const entries = Object.entries(item.competitorPrices ?? {}).filter(
    ([, p]) => Number.isFinite(p) && p > 0
  );
  if (entries.length === 0) {
    return { avg: null, min: null, minCompetitor: null, gapPct: null, priceIndex: null };
  }
  let min = Infinity;
  let minCompetitor = "";
  let sum = 0;
  for (const [comp, price] of entries) {
    sum += price;
    if (price < min) {
      min = price;
      minCompetitor = comp;
    }
  }
  const avg = sum / entries.length;
  const gapPct =
    item.price && item.price > 0 ? ((item.price - min) / min) * 100 : null;
  const priceIndex =
    item.price && item.price > 0 ? (item.price / avg) * 100 : null;
  return { avg, min, minCompetitor, gapPct, priceIndex };
}

export function findDuplicateBarcodes(items: Item[]): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = item.barcode.trim();
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  const duplicates = new Map<string, Item[]>();
  for (const [barcode, list] of groups.entries()) {
    if (list.length > 1) duplicates.set(barcode, list);
  }
  return duplicates;
}

export function findSimilarNames(items: Item[]): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = item.name
      .toLowerCase()
      .replace(/\(.*?\)/g, "")
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  const duplicates = new Map<string, Item[]>();
  for (const [name, list] of groups.entries()) {
    if (list.length > 1) duplicates.set(name, list);
  }
  return duplicates;
}

export function calcBundleBreakSuggestions(items: Item[]): BundleBreakSuggestion[] {
  const suggestions: BundleBreakSuggestion[] = [];
  for (const item of items) {
    const pcsStock = item.stock ?? 0;
    const outerStock = item.outerStock ?? 0;
    const conv = item.conversionFactor && item.conversionFactor > 1 ? item.conversionFactor : 1;
    if (pcsStock < 0 && outerStock > 0 && conv > 1) {
      const deficit = Math.abs(pcsStock);
      const bundlesNeeded = Math.ceil(deficit / conv);
      const bundlesToBreak = Math.min(bundlesNeeded, outerStock);
      const piecesAdded = bundlesToBreak * conv;
      const resultingPcsStock = pcsStock + piecesAdded;
      const remainingOuterStock = outerStock - bundlesToBreak;
      const unitCostReconciled =
        item.cost !== null ? Math.round(item.cost * 100) / 100 : null;
      const totalCostReconciled =
        unitCostReconciled !== null ? piecesAdded * unitCostReconciled : null;

      suggestions.push({
        item,
        bundlesToBreak,
        piecesAdded,
        resultingPcsStock,
        remainingOuterStock,
        totalCostReconciled,
      });
    }
  }
  return suggestions;
}

export function analyzeRisks(items: Item[], lowMarginThreshold = 10): RiskRecord[] {
  const risks: RiskRecord[] = [];
  const dupBarcodes = findDuplicateBarcodes(items);

  for (const item of items) {
    const daily = item.dailySales ?? 0;

    // 1. Pricing Risks
    if (item.price !== null && item.cost !== null && item.cost > 0 && item.price < item.cost) {
      const unitLoss = item.cost - item.price;
      const impact = daily > 0 ? unitLoss * daily * 30 : unitLoss * Math.max(1, item.stock ?? 1);
      risks.push({
        id: `${item.id}-below-cost`,
        item,
        category: "Pricing",
        type: "Selling Below Cost",
        severity: "Critical",
        evidence: `Price ${formatMoney(item.price)} < Cost ${formatMoney(item.cost)} (GP: ${calcMarginPct(item.cost, item.price)?.toFixed(1)}%).`,
        financialImpact: impact,
        suggestedAction: "Raise selling price above cost in Repricer or verify unit cost.",
      });
    } else {
      const gp = calcMarginPct(item.cost, item.price);
      if (gp !== null && gp >= 0 && gp < lowMarginThreshold) {
        risks.push({
          id: `${item.id}-low-margin`,
          item,
          category: "Pricing",
          type: "Low GP Margin",
          severity: "Medium",
          evidence: `Current GP is ${gp.toFixed(1)}%, below ${lowMarginThreshold}% guardrail.`,
          financialImpact: null,
          suggestedAction: "Review price positioning or supplier cost in Repricer.",
        });
      }
    }

    if (item.cost === null || item.cost <= 0) {
      risks.push({
        id: `${item.id}-missing-cost`,
        item,
        category: "Pricing",
        type: "Missing / Zero Cost",
        severity: "High",
        evidence: "Unit cost is missing or zero; GP & repricing calculations blocked.",
        financialImpact: null,
        suggestedAction: "Update unit cost from latest GRN in Item Fixer.",
      });
    }

    // 2. Inventory Risks
    if ((item.stock ?? 0) < 0) {
      const hasOuter = (item.outerStock ?? 0) > 0 && (item.conversionFactor ?? 1) > 1;
      risks.push({
        id: `${item.id}-neg-stock`,
        item,
        category: "Inventory",
        type: "Negative Stock",
        severity: "Critical",
        evidence: `On-hand PCS stock is ${item.stock}${hasOuter ? ` (Outer stock available: ${item.outerStock} × ${item.conversionFactor})` : ""}.`,
        financialImpact: item.cost ? Math.abs(item.stock ?? 0) * item.cost : null,
        suggestedAction: hasOuter
          ? "Run Bundle Break in Item Fixer to convert outer stock to PCS."
          : "Reconcile physical stock or pending GRN.",
      });
    }

    if (item.barcode.trim() && dupBarcodes.has(item.barcode.trim())) {
      risks.push({
        id: `${item.id}-dup-barcode`,
        item,
        category: "Inventory",
        type: "Duplicate Barcode",
        severity: "High",
        evidence: `Barcode ${item.barcode} appears ${dupBarcodes.get(item.barcode.trim())!.length} times.`,
        financialImpact: null,
        suggestedAction: "Review and merge duplicate records in Item Fixer.",
      });
    }

    // 3. Expiry & Wastage Risks
    if (item.expiryDays !== null && item.expiryDays !== undefined && item.expiryDays <= 21) {
      const val = item.cost && item.stock ? Math.max(0, item.stock) * item.cost : null;
      risks.push({
        id: `${item.id}-expiry`,
        item,
        category: "Expiry & Wastage",
        type: "Near-Expiry Inventory",
        severity: item.expiryDays <= 7 ? "Critical" : "High",
        evidence: `Expires in ${item.expiryDays} days with ${item.stock ?? 0} units on hand.`,
        financialImpact: val,
        suggestedAction: "Launch clearance markdown in Promotion Hub.",
      });
    }

    if (daily > 0 && (item.stock ?? 0) > daily * 60) {
      risks.push({
        id: `${item.id}-overstock`,
        item,
        category: "Expiry & Wastage",
        type: "Overstock (>60d cover)",
        severity: "Medium",
        evidence: `${item.stock} units on hand = ${((item.stock ?? 0) / daily).toFixed(0)} days of cover.`,
        financialImpact: item.cost && item.stock ? item.stock * item.cost : null,
        suggestedAction: "Pause reordering and consider bundle promotion.",
      });
    }

    // 4. Purchasing Risks
    if (item.cost && item.wac && item.wac > 0 && item.cost > item.wac * 1.15) {
      const pct = ((item.cost - item.wac) / item.wac) * 100;
      risks.push({
        id: `${item.id}-cost-spike`,
        item,
        category: "Purchasing",
        type: "Unexpected Cost Increase",
        severity: "High",
        evidence: `Latest cost ${formatMoney(item.cost)} is +${pct.toFixed(1)}% above WAC ${formatMoney(item.wac)}.`,
        financialImpact: (item.cost - item.wac) * Math.max(1, item.stock ?? 1),
        suggestedAction: "Verify supplier invoice and update selling price if valid.",
      });
    }

    // 5. Sales Risks
    if (
      item.sales7d !== undefined &&
      item.sales7d !== null &&
      item.sales30d !== undefined &&
      item.sales30d !== null &&
      item.sales30d > 0
    ) {
      const avg7 = item.sales7d / 7;
      const avg30 = item.sales30d / 30;
      if (avg30 >= 1 && avg7 < avg30 * 0.5) {
        risks.push({
          id: `${item.id}-sales-drop`,
          item,
          category: "Sales",
          type: "Declining Sales Velocity",
          severity: "Medium",
          evidence: `7-day avg (${avg7.toFixed(1)}/d) dropped >50% vs 30-day avg (${avg30.toFixed(1)}/d).`,
          financialImpact: null,
          suggestedAction: "Check shelf availability, competitor price gap, or expiry.",
        });
      }
    }
  }

  const order: Record<RiskRecord["severity"], number> = {
    Critical: 0,
    High: 1,
    Medium: 2,
  };
  return risks.sort((a, b) => order[a.severity] - order[b.severity]);
}

export function calcReplenishment(params: {
  stock: number;
  openPoQty: number;
  dailySales: number;
  leadTimeDays: number;
  safetyDays: number;
  coverDays: number;
  packSize: number;
  moq: number;
}) {
  const {
    stock,
    openPoQty,
    dailySales,
    leadTimeDays,
    safetyDays,
    coverDays,
    packSize,
    moq,
  } = params;
  const safeDaily = Math.max(0, dailySales);
  const safePack = Math.max(1, Math.round(packSize));
  const safeMoq = Math.max(1, Math.round(moq));

  const reorderPoint = safeDaily * (leadTimeDays + safetyDays);
  const targetStock = safeDaily * (leadTimeDays + safetyDays + coverDays);
  const effectiveStock = stock + Math.max(0, openPoQty);
  const netNeeded = Math.max(0, targetStock - effectiveStock);
  const needsOrder = effectiveStock <= reorderPoint && netNeeded > 0;

  let orderQty = 0;
  if (needsOrder) {
    const withMoq = Math.max(netNeeded, safeMoq);
    orderQty = Math.ceil(withMoq / safePack) * safePack;
  }

  const daysOfCover = safeDaily > 0 ? Math.max(0, effectiveStock) / safeDaily : null;

  return {
    reorderPoint,
    targetStock,
    effectiveStock,
    orderQty,
    daysOfCover,
    needsOrder,
  };
}
