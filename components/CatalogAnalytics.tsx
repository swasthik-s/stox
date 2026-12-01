"use client";

import { Card } from "@heroui/react";
import { formatMoney } from "@/lib/retail-math";
import type { CatalogAnalytics as Analytics } from "@/lib/catalog-analytics";
import { MetricCard } from "@/components/ui";

type Props = {
  analytics: Analytics;
  lowCoverDays: number;
  expiryWarningDays: number;
};

const TONE_TEXT: Record<string, string> = {
  danger: "text-danger",
  warning: "text-warning",
  default: "text-muted",
  success: "text-success",
};

const TONE_BG: Record<string, string> = {
  danger: "bg-danger",
  warning: "bg-warning",
  default: "bg-muted",
  success: "bg-success",
};

function Panel({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={`gap-2 p-4 ${className ?? ""}`}>
      <div>
        <p className="text-[12px] font-semibold text-foreground">{title}</p>
        {description && <p className="mt-0.5 text-[10px] text-muted">{description}</p>}
      </div>
      {children}
    </Card>
  );
}

export function CatalogAnalytics({
  analytics,
  lowCoverDays,
  expiryWarningDays,
}: Props) {
  const gpTotal = analytics.marginBands.reduce((sum, band) => sum + band.count, 0);
  const riskTotal = analytics.risk.reduce((sum, signal) => sum + signal.count, 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <MetricCard
          label="Canonical SKUs"
          value={analytics.skus.toLocaleString()}
          sub={`${analytics.categoryCount.toLocaleString()} categories${
            analytics.avgCoverDays !== null
              ? ` · ${analytics.avgCoverDays.toFixed(1)}d avg cover`
              : ""
          }`}
          tone="accent"
        />
        <MetricCard
          label="Inventory Value"
          value={formatMoney(analytics.inventoryValue)}
          sub={`${Math.round(analytics.stockUnits).toLocaleString()} units at cost`}
          tone="success"
        />
        <MetricCard
          label="Retail Value"
          value={formatMoney(analytics.retailValue)}
          sub={`${formatMoney(analytics.potentialGpValue)} potential GP on priced stock`}
        />
        <MetricCard
          label="Average GP"
          value={analytics.avgGp !== null ? `${analytics.avgGp.toFixed(1)}%` : "—"}
          sub={
            analytics.weightedGp !== null
              ? `${analytics.weightedGp.toFixed(1)}% inventory-weighted`
              : `${analytics.noGp.toLocaleString()} unpriced`
          }
          tone={
            analytics.avgGp === null
              ? "default"
              : analytics.avgGp < 10
                ? "danger"
                : analytics.avgGp < 20
                  ? "warning"
                  : "success"
          }
        />
        <MetricCard
          label="Needs Attention"
          value={analytics.attention.toLocaleString()}
          sub={`${analytics.stockout} stockout · ${analytics.expiring} expiring · ${analytics.negativeStock} negative`}
          tone={analytics.attention > 0 ? "warning" : "success"}
        />
        <MetricCard
          label="Image Coverage"
          value={`${analytics.imageCoverage}%`}
          sub={`${analytics.missingImage.toLocaleString()} missing photos`}
          tone={analytics.imageCoverage >= 80 ? "success" : "default"}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel
          title="Margin distribution"
          description={`${gpTotal.toLocaleString()} priced SKUs · ${analytics.noGp.toLocaleString()} without cost/price`}
        >
          <div className="flex flex-col gap-2">
            {analytics.marginBands.map((band) => {
              const pct = gpTotal > 0 ? (band.count / gpTotal) * 100 : 0;
              return (
                <div key={band.label} className="flex items-center gap-2">
                  <span className="w-16 shrink-0 text-[10px] text-muted">{band.label}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-secondary">
                    <div
                      className={`h-full rounded-full ${TONE_BG[band.tone]}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="nums w-14 shrink-0 text-right text-[10px] text-foreground">
                    {band.count.toLocaleString()}
                  </span>
                  <span className="nums w-9 shrink-0 text-right text-[10px] text-muted">
                    {pct.toFixed(0)}%
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel
          title="Stock & expiry risk"
          description={`${riskTotal.toLocaleString()} signals at ${lowCoverDays}d cover / ${expiryWarningDays}d expiry`}
        >
          <div className="flex flex-col divide-y divide-separator/60">
            {analytics.risk.map((signal) => (
              <div key={signal.key} className="flex items-center justify-between gap-2 py-1.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`size-1.5 shrink-0 rounded-full ${
                      signal.count > 0 ? TONE_BG[signal.tone] : "bg-separator"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] text-foreground">{signal.label}</p>
                    <p className="truncate text-[9px] text-muted">{signal.hint}</p>
                  </div>
                </div>
                <span
                  className={`nums text-[11px] font-semibold ${
                    signal.count > 0 ? TONE_TEXT[signal.tone] : "text-muted"
                  }`}
                >
                  {signal.count.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel
          title="Category value mix"
          description={`Top ${analytics.categories.length} of ${analytics.categoryCount.toLocaleString()} categories by stock value`}
        >
          {analytics.categories.length === 0 ? (
            <p className="py-6 text-center text-[11px] text-muted">No category data yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {analytics.categories.slice(0, 6).map((slice) => (
                <div key={slice.category}>
                  <div className="mb-0.5 flex items-baseline justify-between gap-2">
                    <span className="truncate text-[11px] text-foreground">
                      {slice.category}
                    </span>
                    <span className="nums shrink-0 text-[10px] text-muted">
                      {formatMoney(slice.value)} · {slice.avgGp !== null ? `${slice.avgGp.toFixed(0)}%` : "—"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-secondary">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${Math.min(100, slice.sharePct)}%` }}
                      />
                    </div>
                    <span className="nums w-9 shrink-0 text-right text-[9px] text-muted">
                      {slice.sharePct.toFixed(0)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel
          title="Top SKUs by stock value"
          description={`Top 10 hold ${analytics.concentrationTopPct.toFixed(0)}% of inventory value`}
          className="lg:col-span-2"
        >
          {analytics.topValue.length === 0 ? (
            <p className="py-6 text-center text-[11px] text-muted">No valued stock yet.</p>
          ) : (
            <div className="flex flex-col divide-y divide-separator/60">
              {analytics.topValue.slice(0, 6).map((sku, index) => (
                <div key={sku.id} className="flex items-center gap-3 py-1.5">
                  <span className="nums w-4 shrink-0 text-[10px] text-muted">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[11px] text-foreground">
                    {sku.name}
                  </span>
                  <span className="nums w-16 shrink-0 text-right text-[10px] text-muted">
                    {sku.coverDays !== null ? `${sku.coverDays.toFixed(0)}d cover` : "no velocity"}
                  </span>
                  <span className="nums w-24 shrink-0 text-right text-[11px] font-medium text-foreground">
                    {formatMoney(sku.value)}
                  </span>
                  <span className="nums w-10 shrink-0 text-right text-[10px] text-muted">
                    {sku.sharePct.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Data quality" description="Fields that block clean pricing and ordering">
          <div className="flex flex-col gap-2.5">
            {[
              {
                label: "Missing cost",
                count: analytics.missingCost,
                total: analytics.skus,
              },
              {
                label: "Missing image",
                count: analytics.missingImage,
                total: analytics.skus,
              },
              {
                label: "Missing barcode",
                count: analytics.missingBarcode,
                total: analytics.skus,
              },
            ].map((row) => {
              const pct = row.total > 0 ? (row.count / row.total) * 100 : 0;
              return (
                <div key={row.label}>
                  <div className="mb-0.5 flex items-baseline justify-between text-[11px]">
                    <span className="text-foreground">{row.label}</span>
                    <span className="nums text-muted">
                      {row.count.toLocaleString()} · {pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-surface-secondary">
                    <div
                      className={`h-full rounded-full ${pct > 5 ? "bg-warning" : "bg-success"}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            <div className="mt-1 flex items-baseline justify-between border-t border-separator pt-2 text-[11px]">
              <span className="text-muted">Dead stock value</span>
              <span className="nums font-semibold text-foreground">
                {formatMoney(analytics.deadStockValue)}
              </span>
            </div>
            <div className="flex items-baseline justify-between text-[11px]">
              <span className="text-muted">Daily units sold</span>
              <span className="nums font-semibold text-foreground">
                {analytics.dailyUnits.toLocaleString()}
              </span>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
