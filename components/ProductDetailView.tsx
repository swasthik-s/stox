"use client";

import { useMemo, useState } from "react";
import { Button, Card, Chip, Separator } from "@heroui/react";
import { ArrowLeft, ImagePlus, Tag, TrendingDown, TrendingUp } from "lucide-react";
import {
  calcCompetitorStats,
  calcMarginPct,
  calcProposedPrice,
  calcReplenishment,
  formatMoney,
  STRATEGY_LABEL,
} from "@/lib/retail-math";
import { resolveRule } from "@/lib/pricing-rules";
import { DEFAULT_CATEGORY_RULES } from "@/lib/sample-data";
import { proxiedImageUrl } from "@/lib/image-url";
import { STORAGE_KEYS, usePersistedState } from "@/lib/use-persisted-state";
import type { AuditEntry, CategoryPricingRule, Item } from "@/lib/types";
import { CellNumberInput } from "@/components/ui";
import { ImageFixDialog } from "@/components/ImageFixDialog";

type Props = {
  item: Item;
  auditLog: AuditEntry[];
  onBack: () => void;
  onUpdateItem: (id: string, patch: Partial<Item>, reason?: string) => void;
  onRequestPriceChange: (item: Item, newPrice: number) => void;
};

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-separator bg-surface px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">{label}</p>
      <p className="nums mt-1 text-[15px] font-semibold text-foreground">{value}</p>
      {sub && <p className="mt-0.5 text-[10px] text-muted">{sub}</p>}
    </div>
  );
}

function Panel({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-foreground">{title}</p>
          {description && <p className="mt-0.5 text-[11px] text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className="text-[11px] text-muted">{label}</span>
      <span className="nums text-right text-[12px] font-medium text-foreground">{value}</span>
    </div>
  );
}

export function ProductDetailView({
  item,
  auditLog,
  onBack,
  onUpdateItem,
  onRequestPriceChange,
}: Props) {
  const [fixOpen, setFixOpen] = useState(false);
  const [rules] = usePersistedState<CategoryPricingRule[]>(
    STORAGE_KEYS.pricingRules,
    DEFAULT_CATEGORY_RULES
  );
  const [draftPrice, setDraftPrice] = useState<number | null>(item.price);
  const [draftCost, setDraftCost] = useState<number | null>(item.cost);
  const [draftStock, setDraftStock] = useState<number | null>(item.stock);

  const rule = useMemo(() => resolveRule(rules, item.category), [rules, item.category]);
  const competitor = useMemo(() => calcCompetitorStats(item), [item]);
  const gp = calcMarginPct(item.cost, item.price);
  const proposal = useMemo(
    () =>
      calcProposedPrice({
        cost: item.cost,
        targetMarginPct: rule.targetGpPct,
        minMarginPct: rule.minGpPct,
        maxMarginPct: rule.maxGpPct,
        rounding: "0.95",
        competitorMin: competitor.min,
        isKvi: item.isKvi,
        strategy: rule.strategy,
        undercutPct: rule.undercutPct,
        currentPrice: item.price,
        maxChangePct: rule.maxChangePct,
      }),
    [item, rule, competitor.min]
  );

  const cover =
    (item.dailySales ?? 0) > 0 ? Math.max(0, item.stock ?? 0) / (item.dailySales as number) : null;
  const stockValue = item.cost && item.stock ? Math.max(0, item.stock) * item.cost : null;
  const monthlyRevenue =
    item.sales30d && item.price ? item.sales30d * item.price : null;
  const monthlyGp =
    item.sales30d && item.price !== null && item.cost !== null
      ? item.sales30d * (item.price - item.cost)
      : null;

  const replenishment = calcReplenishment({
    stock: item.stock ?? 0,
    openPoQty: item.openPoQty ?? 0,
    dailySales: item.dailySales ?? 0,
    leadTimeDays: 3,
    safetyDays: 2,
    coverDays: 10,
    packSize: item.packSize ?? 1,
    moq: item.moq ?? 1,
  });

  const history = auditLog.filter((entry) => entry.itemName === item.name).slice(0, 8);
  const competitors = Object.entries(item.competitorPrices ?? {}).sort((a, b) => a[1] - b[1]);
  const maxCompetitor = competitors.reduce((max, [, price]) => Math.max(max, price), 0);
  const image = proxiedImageUrl(item.imageUrl);
  const pricingDirty =
    (draftPrice ?? null) !== (item.price ?? null) ||
    (draftCost ?? null) !== (item.cost ?? null) ||
    (draftStock ?? null) !== (item.stock ?? null);

  const tags: { label: string; tone: "accent" | "success" | "warning" | "danger" | "default" }[] = [];
  if (item.isKvi) tags.push({ label: "KVI", tone: "accent" });
  if (item.activePromotion) tags.push({ label: item.activePromotion, tone: "accent" });
  if (gp !== null && gp < rule.minGpPct) tags.push({ label: `Below ${rule.minGpPct}% floor`, tone: "danger" });
  if ((item.stock ?? 0) < 0) tags.push({ label: "Negative stock", tone: "danger" });
  if (cover !== null && cover < 7) tags.push({ label: `${cover.toFixed(1)}d cover`, tone: "warning" });
  if (item.expiryDays !== null && item.expiryDays !== undefined && item.expiryDays <= 21) {
    tags.push({ label: `Expiry ${item.expiryDays}d`, tone: "warning" });
  }
  if (!image) tags.push({ label: "No image", tone: "default" });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[12px] text-muted">
          <Button size="sm" variant="ghost" onPress={onBack}>
            <ArrowLeft className="size-3.5" aria-hidden /> Item Master
          </Button>
          <span>/</span>
          <span className="truncate font-medium text-foreground">{item.name}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onPress={() => setFixOpen(true)}>
            <ImagePlus className="size-3.5" aria-hidden /> Fix image
          </Button>
          <Button
            size="sm"
            onPress={() => onRequestPriceChange(item, proposal.price as number)}
            isDisabled={
              proposal.price === null || item.price === null || proposal.price === item.price
            }
          >
            <Tag className="size-3.5" aria-hidden /> Request {formatMoney(proposal.price)}
          </Button>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-4 md:flex-row">
          <div className="relative flex size-[180px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-separator bg-white">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt={item.name} className="size-full object-contain p-2" />
            ) : (
              <div className="flex flex-col items-center gap-1 text-muted">
                <ImagePlus className="size-5" aria-hidden />
                <span className="text-[11px]">No image</span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-foreground">{item.name}</h2>
                <p className="mono mt-0.5 text-[11px] text-muted">
                  {item.itemNumber ? `${item.itemNumber} · ` : ""}
                  {item.barcode}
                </p>
              </div>
              <Chip size="sm" variant="soft" color="accent">
                {item.category || "Uncategorised"}
              </Chip>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {tags.length === 0 ? (
                <Chip size="sm" variant="soft" color="success">
                  Healthy
                </Chip>
              ) : (
                tags.map((tag) => (
                  <Chip key={tag.label} size="sm" variant="soft" color={tag.tone}>
                    {tag.label}
                  </Chip>
                ))
              )}
            </div>

            <Separator className="my-3" />

            <div className="grid grid-cols-2 gap-x-6 gap-y-0 sm:grid-cols-3">
              <Row label="Brand" value={item.brand ?? "—"} />
              <Row label="Supplier" value={item.supplierName ?? "—"} />
              <Row label="Base unit" value={item.baseUnit ?? "PCS"} />
              <Row label="Purchase unit" value={item.purchaseUnit ?? "—"} />
              <Row label="Conversion" value={item.conversionFactor ?? "—"} />
              <Row label="Pack size" value={item.packSize ?? "—"} />
              <Row label="MOQ" value={item.moq ?? "—"} />
              <Row label="Open PO" value={item.openPoQty ?? "—"} />
              <Row label="Expiry" value={item.expiryDays !== null && item.expiryDays !== undefined ? `${item.expiryDays} days` : "—"} />
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat
          label="Selling price"
          value={formatMoney(item.price)}
          sub={`${rule.category} target ${rule.targetGpPct}% GP`}
        />
        <Stat
          label="Gross profit"
          value={gp !== null ? `${gp.toFixed(1)}%` : "—"}
          sub={`Floor ${rule.minGpPct}% · ceiling ${rule.maxGpPct}%`}
        />
        <Stat
          label="Stock cover"
          value={cover !== null ? `${cover.toFixed(1)} days` : "—"}
          sub={`${item.stock ?? 0} ${item.baseUnit ?? "PCS"} on hand`}
        />
        <Stat
          label="Price index"
          value={competitor.priceIndex !== null ? competitor.priceIndex.toFixed(0) : "—"}
          sub={
            competitor.min !== null
              ? `Lowest ${formatMoney(competitor.min)} · ${competitor.minCompetitor}`
              : "No competitor prices"
          }
        />
        <Stat
          label="30-day revenue"
          value={formatMoney(monthlyRevenue)}
          sub={monthlyGp !== null ? `${formatMoney(monthlyGp)} gross profit` : "No sales history"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Pricing intelligence"
          description={`Rule: ${STRATEGY_LABEL[proposal.strategy]} · ${rule.targetGpPct}% target, ${rule.minGpPct}% floor, max ${rule.maxChangePct ?? 0}% move`}
        >
          <div className="mb-3 flex items-end justify-between gap-3 rounded-lg border border-separator bg-surface-secondary px-3 py-2.5">
            <div>
              <p className="text-[10px] uppercase tracking-[0.08em] text-muted">Recommended</p>
              <p className="nums text-lg font-bold text-foreground">{formatMoney(proposal.price)}</p>
              <p className="text-[10px] text-muted">
                {proposal.gpPct !== null ? `${proposal.gpPct.toFixed(1)}% GP` : "—"} ·{" "}
                {proposal.price !== null && item.price !== null
                  ? proposal.price > item.price
                    ? `+${formatMoney(proposal.price - item.price)}`
                    : proposal.price < item.price
                      ? `−${formatMoney(item.price - proposal.price)}`
                      : "no change"
                  : "—"}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              {proposal.guardrail !== "none" && (
                <Chip size="sm" variant="soft" color="warning">
                  {proposal.guardrail.replace("_", " ")}
                </Chip>
              )}
              <Button
                size="sm"
                variant="secondary"
                onPress={() => onRequestPriceChange(item, proposal.price as number)}
                isDisabled={
                  proposal.price === null || item.price === null || proposal.price === item.price
                }
              >
                Send for approval
              </Button>
            </div>
          </div>
          <p className="mb-3 text-[11px] leading-relaxed text-muted">{proposal.explanation}</p>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <p className="mb-1 text-[10px] text-muted">Selling price</p>
              <CellNumberInput
                aria-label="Selling price"
                value={draftPrice}
                step={0.01}
                className="w-full"
                onValueChange={setDraftPrice}
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] text-muted">Unit cost</p>
              <CellNumberInput
                aria-label="Unit cost"
                value={draftCost}
                step={0.01}
                className="w-full"
                onValueChange={setDraftCost}
              />
            </div>
            <div>
              <p className="mb-1 text-[10px] text-muted">Stock</p>
              <CellNumberInput
                aria-label="Stock"
                value={draftStock}
                className="w-full"
                onValueChange={setDraftStock}
              />
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="nums text-[10px] text-muted">
              GP after edit:{" "}
              {calcMarginPct(draftCost, draftPrice) !== null
                ? `${(calcMarginPct(draftCost, draftPrice) as number).toFixed(1)}%`
                : "—"}
            </span>
            <Button
              size="sm"
              isDisabled={!pricingDirty}
              onPress={() => {
                const patch: Partial<Item> = {};
                if (draftPrice !== item.price) patch.price = draftPrice;
                if (draftCost !== item.cost) {
                  patch.cost = draftCost;
                  patch.wac = draftCost;
                }
                if (draftStock !== item.stock) patch.stock = draftStock;
                if (Object.keys(patch).length === 0) return;
                onUpdateItem(item.id, patch, "Product detail edit");
              }}
            >
              Save pricing
            </Button>
          </div>
        </Panel>

        <Panel
          title="Market position"
          description={
            competitors.length > 0
              ? `${competitors.length} competitor prices · index ${competitor.priceIndex?.toFixed(0) ?? "—"}`
              : "No competitor survey imported for this item"
          }
        >
          {competitors.length === 0 ? (
            <p className="rounded-md border border-dashed border-separator px-3 py-6 text-center text-[11px] text-muted">
              Import a competitor survey to see price gaps here.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {competitors.map(([name, price]) => {
                const width = maxCompetitor > 0 ? Math.max(6, Math.round((price / maxCompetitor) * 100)) : 6;
                const gap =
                  item.price && item.price > 0 ? ((item.price - price) / price) * 100 : null;
                return (
                  <div key={name}>
                    <div className="flex items-baseline justify-between text-[11px]">
                      <span className="font-medium text-foreground">{name}</span>
                      <span className="nums text-muted">{formatMoney(price)}</span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-surface-secondary">
                      <div
                        className={`h-full rounded-full ${
                          item.price !== null && item.price <= price ? "bg-success" : "bg-warning"
                        }`}
                        style={{ width: `${width}%` }}
                      />
                    </div>
                    {gap !== null && (
                      <p
                        className={`mt-0.5 flex items-center gap-1 text-[10px] ${
                          gap > 0 ? "text-danger" : "text-success"
                        }`}
                      >
                        {gap > 0 ? (
                          <TrendingUp className="size-3" aria-hidden />
                        ) : (
                          <TrendingDown className="size-3" aria-hidden />
                        )}
                        {gap > 0 ? `${gap.toFixed(1)}% above` : `${Math.abs(gap).toFixed(1)}% below`} this competitor
                      </p>
                    )}
                  </div>
                );
              })}
              <Separator />
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <p className="text-muted">Lowest</p>
                  <p className="nums font-semibold text-foreground">{formatMoney(competitor.min)}</p>
                </div>
                <div>
                  <p className="text-muted">Average</p>
                  <p className="nums font-semibold text-foreground">{formatMoney(competitor.avg)}</p>
                </div>
                <div>
                  <p className="text-muted">Our gap</p>
                  <p
                    className={`nums font-semibold ${
                      competitor.gapPct !== null && competitor.gapPct > 0 ? "text-danger" : "text-success"
                    }`}
                  >
                    {competitor.gapPct !== null
                      ? `${competitor.gapPct > 0 ? "+" : ""}${competitor.gapPct.toFixed(1)}%`
                      : "—"}
                  </p>
                </div>
              </div>
            </div>
          )}
        </Panel>

        <Panel title="Stock & demand" description="Velocity-driven cover and the next replenishment suggestion">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="On hand" value={`${item.stock ?? 0}`} sub={item.baseUnit ?? "PCS"} />
            <Stat label="Outer stock" value={`${item.outerStock ?? 0}`} sub="Outer units" />
            <Stat label="Open PO" value={`${item.openPoQty ?? 0}`} sub="Incoming" />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Stat label="7 day" value={`${item.sales7d ?? "—"}`} sub="Units" />
            <Stat label="30 day" value={`${item.sales30d ?? "—"}`} sub="Units" />
            <Stat label="90 day" value={`${item.sales90d ?? "—"}`} sub="Units" />
          </div>
          <Separator className="my-3" />
          <Row label="Daily velocity" value={item.dailySales ? `${item.dailySales.toFixed(1)} / day` : "—"} />
          <Row label="Days of cover" value={cover !== null ? `${cover.toFixed(1)} days` : "—"} />
          <Row label="Stock value at cost" value={formatMoney(stockValue)} />
          <Row
            label="Suggested order"
            value={
              replenishment.needsOrder
                ? `${replenishment.orderQty} ${item.baseUnit ?? "PCS"}`
                : "Covered"
            }
          />
          <Row label="Reorder point" value={`${Math.round(replenishment.reorderPoint)}`} />
        </Panel>

        <Panel title="Record & activity" description="Where the image and data came from, and who changed what">
          <div className="grid grid-cols-2 gap-x-4">
            <Row label="Image source" value={item.imageSource ?? "—"} />
            <Row
              label="Image match"
              value={item.imageConfidence !== null && item.imageConfidence !== undefined ? `${item.imageConfidence}%` : "—"}
            />
            <Row label="Promotion" value={item.activePromotion ?? "None"} />
            <Row label="Stored barcodes" value={`${1 + (item.extraBarcodes?.length ?? 0)}`} />
          </div>
          {item.extraBarcodes && item.extraBarcodes.length > 0 && (
            <div className="mt-2 rounded-md border border-separator bg-surface-secondary p-2">
              {item.extraBarcodes.map((relation) => (
                <p key={relation.barcode} className="mono text-[10px] text-muted">
                  {relation.unit}: {relation.barcode} (×{relation.conversionToBase})
                </p>
              ))}
            </div>
          )}
          <Separator className="my-3" />
          {history.length === 0 ? (
            <p className="text-[11px] text-muted">No activity recorded for this item yet.</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {history.map((entry) => (
                <div key={entry.id} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-foreground">{entry.action}</p>
                    <p className="truncate text-[10px] text-muted">
                      {entry.module} · {entry.userRole}
                      {entry.reason ? ` · ${entry.reason}` : ""}
                    </p>
                  </div>
                  <span className="mono shrink-0 text-[10px] text-muted">{entry.timestamp}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <ImageFixDialog
        item={item}
        isOpen={fixOpen}
        onClose={() => setFixOpen(false)}
        onApply={(patch) => onUpdateItem(item.id, patch, `Image set from ${patch.imageSource}`)}
        onRemove={() =>
          onUpdateItem(
            item.id,
            { imageUrl: undefined, imageSource: undefined, imageConfidence: null },
            "Image removed"
          )
        }
      />
    </div>
  );
}
