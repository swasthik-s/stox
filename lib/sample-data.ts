import { CategoryPricingRule } from "./types";

export const DEFAULT_CATEGORY_RULES: CategoryPricingRule[] = [
  { category: "Dairy & Chilled", targetGpPct: 22, minGpPct: 14, maxGpPct: 35 },
  { category: "Grains & Rice", targetGpPct: 18, minGpPct: 10, maxGpPct: 28 },
  { category: "Beverages", targetGpPct: 24, minGpPct: 12, maxGpPct: 38 },
  { category: "Snacks & Confectionery", targetGpPct: 28, minGpPct: 16, maxGpPct: 45 },
  { category: "Cooking & Oils", targetGpPct: 16, minGpPct: 8, maxGpPct: 25 },
  { category: "Personal Care", targetGpPct: 32, minGpPct: 18, maxGpPct: 50 },
];
