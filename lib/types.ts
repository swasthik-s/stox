export type ModuleName =
  | "Overview"
  | "AI Workspace"
  | "Item Master"
  | "Item Fixer"
  | "Repricer"
  | "Risk Analyser"
  | "Order Creator"
  | "Promotion Hub"
  | "Reports"
  | "Approvals"
  | "Administration";

export const ALL_MODULES: ModuleName[] = [
  "Overview",
  "AI Workspace",
  "Item Master",
  "Item Fixer",
  "Repricer",
  "Risk Analyser",
  "Order Creator",
  "Promotion Hub",
  "Reports",
  "Approvals",
  "Administration",
];

export type UserRole =
  | "Administrator"
  | "Management"
  | "Pricing Manager"
  | "Purchasing Staff"
  | "Inventory Staff"
  | "Viewer";

export type AppUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** Modules/sections of the app this user may open. */
  permissions: ModuleName[];
  active: boolean;
  createdAt: string;
};

export type PackagingUnit = "PCS" | "INNER" | "OUTER" | "KG" | "BOX" | "PACK";

export type BarcodeRelation = {
  barcode: string;
  unit: PackagingUnit;
  conversionToBase: number;
  isPrimary?: boolean;
};

export type Item = {
  id: string;
  itemNumber?: string;
  barcode: string;
  extraBarcodes?: BarcodeRelation[];
  name: string;
  brand?: string;
  category: string;
  baseUnit?: PackagingUnit;
  purchaseUnit?: PackagingUnit;
  conversionFactor?: number;
  stock: number | null;
  outerStock?: number | null;
  cost: number | null;
  wac?: number | null;
  price: number | null;
  taxRate?: number | null;
  isKvi?: boolean;
  dailySales?: number | null;
  sales7d?: number | null;
  sales30d?: number | null;
  sales90d?: number | null;
  packSize?: number | null;
  moq?: number | null;
  openPoQty?: number | null;
  supplierName?: string;
  expiryDays?: number | null;
  imageUrl?: string;
  imageSource?: string;
  imageConfidence?: number | null;
  competitorPrices?: Record<string, number>;
  activePromotion?: string | null;
};

export type ItemBulkUpdate = { id: string; patch: Partial<Item> };

export type ImageCandidate = {
  found: boolean;
  barcode: string;
  source: string | null;
  licence: string | null;
  productName: string | null;
  brand: string | null;
  quantity: string | null;
  imageUrl: string | null;
  confidence: number | null;
  matchNotes: string;
  checkedSources: string[];
  rateLimited?: boolean;
};

export type ImageSearchCandidate = {
  id: string;
  imageUrl: string;
  thumbnailUrl: string;
  title: string;
  sourceUrl: string | null;
  domain: string;
  confidence: number;
  reasons: string[];
};

export type ImageSearchResponse = {
  provider: "google" | "bing" | "none";
  query: string;
  candidates: ImageSearchCandidate[];
  notes: string;
  setup?: string;
  error?: string;
};

export type RiskCategory =
  | "Pricing"
  | "Inventory"
  | "Expiry & Wastage"
  | "Purchasing"
  | "Sales";

export type RiskSeverity = "Critical" | "High" | "Medium";

export type RiskRecord = {
  id: string;
  item: Item;
  category: RiskCategory;
  type: string;
  severity: RiskSeverity;
  evidence: string;
  financialImpact: number | null;
  suggestedAction: string;
};

export type RoundingRule = "none" | "0.25" | "0.50" | "0.95" | "0.99";

export type PricingStrategy = "margin" | "match_min" | "undercut" | "premium" | "hold";

export type CategoryPricingRule = {
  category: string;
  targetGpPct: number;
  minGpPct: number;
  maxGpPct: number;
  /** How the recommended shelf price is positioned against competitors. */
  strategy?: PricingStrategy;
  /** Percentage used by the undercut (or premium) strategy. */
  undercutPct?: number;
  /** Guardrail: largest allowed move against the current shelf price, in %. */
  maxChangePct?: number;
};

export type ApprovalActionType =
  | "Selling Price Change"
  | "Product Merge"
  | "Item Deletion"
  | "Stock Correction"
  | "Bundle Break"
  | "Purchase Order"
  | "Promotion Activation";

export type ApprovalStatus = "Pending" | "Approved" | "Rejected";

export type ApprovalRequest = {
  id: string;
  actionType: ApprovalActionType;
  itemName: string;
  previousValue: string;
  newValue: string;
  reason: string;
  requestedBy: UserRole;
  timestamp: string;
  status: ApprovalStatus;
  payload:
    | { kind: "price_update"; updates: { id: string; newPrice: number }[] }
    | { kind: "merge"; keepId: string; removeId: string }
    | { kind: "delete_item"; itemId: string }
    | { kind: "bundle_break"; itemId: string; bundlesToBreak: number }
    | { kind: "stock_fix"; itemId: string; newStock: number }
    | {
        kind: "po_submit";
        supplier: string;
        totalUnits: number;
        totalCost: number;
        lines: { itemId: string; qty: number }[];
      }
    | {
        kind: "promo_activate";
        campaignName: string;
        itemCount: number;
        itemIds: string[];
      };
};

export type AuditEntry = {
  id: string;
  timestamp: string;
  module: ModuleName;
  userRole: UserRole;
  action: string;
  itemName: string;
  previousValue?: string;
  newValue?: string;
  reason?: string;
  approvalStatus?: ApprovalStatus | "Direct";
};

export type PromoType = "percent" | "fixed" | "buy_x_get_y" | "bundle";

export type ImportFileType =
  | "item_master"
  | "sales_report"
  | "stock_report"
  | "competitor_survey"
  | "supplier_info";
