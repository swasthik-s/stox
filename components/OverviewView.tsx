"use client";

import { useMemo } from "react";
import { Button, Card, ProgressBar } from "@heroui/react";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckSquare,
  DollarSign,
  Package,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Tag,
  TrendingUp,
  WandSparkles,
} from "lucide-react";
import { calcCompetitorStats, calcMarginPct, formatMoney } from "@/lib/retail-math";
import { ApprovalRequest, Item, ModuleName, RiskRecord } from "@/lib/types";
import { EmptyPanel, MetricCard, PanelCard, severityColor, StatusChip } from "@/components/ui";

type Props = {
  items: Item[];
  risks: RiskRecord[];
  approvals: ApprovalRequest[];
  isDemo: boolean;
  onNavigate: (module: ModuleName) => void;
  onLoadDemo: () => void;
};

const MODULE_CARDS: { name: ModuleName; desc: string; icon: typeof Package }[] = [
  { name: "AI Workspace", desc: "Natural-language Copilot grounded in records", icon: Bot },
  { name: "Item Master", desc: "Canonical SKUs, multi-barcodes & WAC", icon: Package },
  { name: "Item Fixer", desc: "Duplicates, units & Bundle Break engine", icon: WandSparkles },
  { name: "Repricer", desc: "Category GP rules & competitor benchmarking", icon: Tag },
  { name: "Order Creator", desc: "7/30/90d demand, Open POs & MOQ drafts", icon: ShoppingCart },
  { name: "Promotion Hub", desc: "Buy X Get Y, Bundles & Incremental GP", icon: Sparkles },
];

function riskTarget(category: string): ModuleName {
  if (category === "Pricing") return "Repricer";
  if (category === "Expiry & Wastage") return "Promotion Hub";
  if (category === "Purchasing") return "Order Creator";
  if (category === "Sales") return "Risk Analyser";
  return "Item Fixer";
}

export function OverviewView({
  items,
  risks,
  approvals,
  isDemo,
  onNavigate,
  onLoadDemo,
}: Props) {
  const analytics = useMemo(() => {
    let inventoryCostValue = 0;
    let dailyRevenue = 0;
    const gpValues: number[] = [];
    let negStockCount = 0;
    let cheaperCount = 0;
    let pricierCount = 0;

    const categoryMap = new Map<string, { count: number; value: number; gps: number[] }>();

    for (const item of items) {
      const stock = Math.max(0, item.stock ?? 0);
      if ((item.stock ?? 0) < 0) negStockCount++;
      if (item.cost && item.cost > 0) inventoryCostValue += stock * item.cost;
      if (item.price && item.dailySales) dailyRevenue += item.price * item.dailySales;

      const gp = calcMarginPct(item.cost, item.price);
      if (gp !== null) gpValues.push(gp);

      const comp = calcCompetitorStats(item);
      if (comp.gapPct !== null) {
        if (comp.gapPct > 0.5) pricierCount++;
        else if (comp.gapPct < -0.5) cheaperCount++;
      }

      const cat = item.category.trim() || "Uncategorised";
      const entry = categoryMap.get(cat) ?? { count: 0, value: 0, gps: [] };
      entry.count++;
      if (item.cost && item.cost > 0) entry.value += stock * item.cost;
      if (gp !== null) entry.gps.push(gp);
      categoryMap.set(cat, entry);
    }

    const avgGp =
      gpValues.length > 0 ? gpValues.reduce((a, b) => a + b, 0) / gpValues.length : null;

    const categories = Array.from(categoryMap.entries())
      .map(([name, data]) => ({
        name,
        count: data.count,
        value: data.value,
        avgGp:
          data.gps.length > 0 ? data.gps.reduce((a, b) => a + b, 0) / data.gps.length : null,
      }))
      .sort((a, b) => b.value - a.value);

    return { inventoryCostValue, dailyRevenue, avgGp, negStockCount, cheaperCount, pricierCount, categories };
  }, [items]);

  const pendingApprovals = approvals.filter((a) => a.status === "Pending").length;
  const criticalRisks = risks.filter((r) => r.severity === "Critical").length;
  const maxCategoryValue = Math.max(1, ...analytics.categories.map((c) => c.value));

  return (
    <div className="flex flex-col gap-5">
      {items.length === 0 && (
        <Card className="border-accent/20 bg-accent-soft/40">
          <Card.Header className="flex flex-row items-center justify-between gap-4">
            <div>
              <Card.Title render={(props) => <h2 {...props} />}>Load your retail workspace</Card.Title>
              <Card.Description>
                Import an iTrade Item Master CSV above, or load the Al Madina demo dataset to
                inspect live margin, competitor, bundle-break, and replenishment analytics.
              </Card.Description>
            </div>
            <Button onPress={onLoadDemo} className="shrink-0">
              Load Al Madina Demo Dataset
            </Button>
          </Card.Header>
        </Card>
      )}

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard
          label="Canonical SKUs"
          value={items.length.toLocaleString()}
          sub={isDemo ? "Al Madina demo data" : "Active item master"}
          icon={<Package className="size-4" aria-hidden />}
          tone="accent"
        />
        <MetricCard
          label="Inventory Valuation"
          value={formatMoney(analytics.inventoryCostValue)}
          sub={`Est. daily sales: ${formatMoney(analytics.dailyRevenue)}`}
          icon={<DollarSign className="size-4" aria-hidden />}
          tone="success"
        />
        <MetricCard
          label="Average Gross Profit"
          value={analytics.avgGp !== null ? `${analytics.avgGp.toFixed(1)}%` : "—"}
          sub={`${analytics.cheaperCount} beat market · ${analytics.pricierCount} above min`}
          icon={<TrendingUp className="size-4" aria-hidden />}
        />
        <MetricCard
          label="Critical & High Risks"
          value={risks.length.toLocaleString()}
          sub={`${criticalRisks} critical · ${analytics.negStockCount} negative stock`}
          icon={<ShieldAlert className="size-4" aria-hidden />}
          tone={risks.length > 0 ? "danger" : "success"}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <PanelCard
          title="Category Valuation & Margin Analysis"
          description="Stock value at cost and average GP% across departments"
          actions={
            <Button variant="secondary" size="sm" onPress={() => onNavigate("Repricer")}>
              Open Repricer <ArrowRight className="size-3.5" aria-hidden />
            </Button>
          }
        >
          {analytics.categories.length === 0 ? (
            <EmptyPanel title="No category data loaded yet." className="py-8" />
          ) : (
            <div className="flex flex-col gap-4">
              {analytics.categories.slice(0, 6).map((cat) => (
                <div key={cat.name}>
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-foreground">
                      {cat.name}{" "}
                      <span className="text-muted">({cat.count} SKUs)</span>
                    </span>
                    <span className="nums text-muted">
                      {formatMoney(cat.value)} ·{" "}
                      <span className="font-semibold text-foreground">
                        {cat.avgGp !== null ? `${cat.avgGp.toFixed(1)}% GP` : "—"}
                      </span>
                    </span>
                  </div>
                  <ProgressBar
                    aria-label={`${cat.name} valuation share`}
                    value={(cat.value / maxCategoryValue) * 100}
                    className="w-full"
                  >
                    <ProgressBar.Track className="h-1.5">
                      <ProgressBar.Fill />
                    </ProgressBar.Track>
                  </ProgressBar>
                </div>
              ))}
            </div>
          )}
        </PanelCard>

        <PanelCard
          title="Priority Action Queue"
          description="Top commercial & inventory anomalies requiring review"
          actions={
            <Button variant="secondary" size="sm" onPress={() => onNavigate("Risk Analyser")}>
              View all ({risks.length}) <ArrowRight className="size-3.5" aria-hidden />
            </Button>
          }
        >
          {risks.length === 0 ? (
            <EmptyPanel title="No active risk alerts." className="py-8" />
          ) : (
            <div className="flex flex-col divide-y divide-separator">
              {risks.slice(0, 5).map((r) => (
                <Button key={r.id} variant="ghost" className="flex h-auto w-full items-center justify-between gap-3 py-3" onPress={() => onNavigate(riskTarget(r.category))}>
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                        r.severity === "Critical"
                          ? "bg-danger-soft text-danger-soft-foreground"
                          : "bg-warning-soft text-warning-soft-foreground"
                      }`}
                    >
                      <AlertTriangle className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-foreground">
                        {r.type} — {r.item.name}
                      </p>
                      <p className="truncate text-[11px] text-muted">{r.evidence}</p>
                    </div>
                  </div>
                  <StatusChip status={r.severity} color={severityColor(r.severity)} />
                </Button>
              ))}
            </div>
          )}
        </PanelCard>
      </div>

      <PanelCard
        title="Platform Modules & Governance"
        description={`${pendingApprovals} pending approval(s) · Jump directly to any intelligence engine`}
        actions={
          <Button variant="secondary" size="sm" onPress={() => onNavigate("Approvals")}>
            <CheckSquare className="size-4" aria-hidden /> Approvals ({pendingApprovals})
          </Button>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODULE_CARDS.map(({ name, desc, icon: Icon }) => (
            <Card
              key={name}
              className="cursor-pointer transition-colors hover:bg-surface-hover"
              role="button"
              tabIndex={0}
              onClick={() => onNavigate(name)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") onNavigate(name);
              }}
            >
              <Card.Content className="flex flex-row items-center gap-3 p-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-default text-default-foreground">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-foreground">
                    {name}
                  </span>
                  <span className="block truncate text-[11px] text-muted">{desc}</span>
                </span>
              </Card.Content>
            </Card>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}

