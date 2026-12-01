"use client";

import { useMemo, useState } from "react";
import { Button, Separator } from "@heroui/react";
import {
  BarChart3,
  Download,
  DollarSign,
  Package,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { calcMarginPct, formatMoney } from "@/lib/retail-math";
import {
  ApprovalRequest,
  AuditEntry,
  Item,
  RiskCategory,
  RiskRecord,
  RiskSeverity,
} from "@/lib/types";
import {
  EmptyPanel,
  MetricCard,
  PanelCard,
  StatusChip,
  TablePagination,
  usePagination,
} from "@/components/ui";
import { Table } from "@heroui/react";

const RISK_CATEGORIES: RiskCategory[] = [
  "Pricing",
  "Inventory",
  "Expiry & Wastage",
  "Purchasing",
  "Sales",
];

const SEVERITIES: RiskSeverity[] = ["Critical", "High", "Medium"];

type Props = {
  items: Item[];
  risks: RiskRecord[];
  approvals: ApprovalRequest[];
  auditLog: AuditEntry[];
};

export function ReportsView({ items, risks, approvals, auditLog }: Props) {
  const [pageSize] = useState(25);

  const summary = useMemo(() => {
    let inventoryCostValue = 0;
    let dailyRevenue = 0;
    let negStockCount = 0;
    const gpValues: number[] = [];
    const categoryMap = new Map<string, { count: number; value: number; gps: number[] }>();

    for (const item of items) {
      const stock = Math.max(0, item.stock ?? 0);
      if ((item.stock ?? 0) < 0) negStockCount++;
      if (item.cost && item.cost > 0) inventoryCostValue += stock * item.cost;
      if (item.price && item.dailySales) dailyRevenue += item.price * item.dailySales;
      const gp = calcMarginPct(item.cost, item.price);
      if (gp !== null) gpValues.push(gp);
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
          data.gps.length > 0
            ? data.gps.reduce((a, b) => a + b, 0) / data.gps.length
            : null,
      }))
      .sort((a, b) => b.value - a.value);

    return { inventoryCostValue, dailyRevenue, negStockCount, avgGp, categories };
  }, [items]);

  const riskByCategory = useMemo(() => {
    return RISK_CATEGORIES.map((cat) => {
      const subset = risks.filter((r) => r.category === cat);
      return {
        category: cat,
        total: subset.length,
        critical: subset.filter((r) => r.severity === "Critical").length,
        high: subset.filter((r) => r.severity === "High").length,
        medium: subset.filter((r) => r.severity === "Medium").length,
        impact: subset.reduce((s, r) => s + (r.financialImpact ?? 0), 0),
      };
    });
  }, [risks]);

  const topValueItems = useMemo(() => {
    return items
      .map((i) => ({
        item: i,
        stockValue: (Math.max(0, i.stock ?? 0) * (i.cost ?? 0)) || 0,
        gp: calcMarginPct(i.cost, i.price),
      }))
      .sort((a, b) => b.stockValue - a.stockValue)
      .slice(0, 15);
  }, [items]);

  const catPaging = usePagination(summary.categories, pageSize);

  const pendingApprovals = approvals.filter((a) => a.status === "Pending").length;
  const totalRiskImpact = risks.reduce((s, r) => s + (r.financialImpact ?? 0), 0);

  function exportInventoryCsv() {
    downloadCsv(
      "stox-inventory-valuation.csv",
      ["Item Number", "Barcode", "Item Name", "Category", "Stock", "Cost", "Stock Value", "Price", "GP %"],
      items.map((i) => [
        i.itemNumber ?? "",
        i.barcode,
        i.name,
        i.category,
        i.stock ?? "",
        i.cost ?? "",
        ((Math.max(0, i.stock ?? 0) * (i.cost ?? 0)) || 0).toFixed(2),
        i.price ?? "",
        calcMarginPct(i.cost, i.price)?.toFixed(2) ?? "",
      ])
    );
  }

  function exportRiskCsv() {
    downloadCsv(
      "stox-risk-summary.csv",
      ["Category", "Critical", "High", "Medium", "Total", "Financial Impact"],
      riskByCategory.map((r) => [
        r.category,
        r.critical,
        r.high,
        r.medium,
        r.total,
        r.impact.toFixed(2),
      ])
    );
  }

  function exportAuditCsv() {
    downloadCsv(
      "stox-audit-trail.csv",
      ["Time", "Role", "Module", "Action", "Item", "Previous", "New", "Reason"],
      auditLog.map((e) => [
        e.timestamp,
        e.userRole,
        e.module,
        e.action,
        e.itemName,
        e.previousValue ?? "",
        e.newValue ?? "",
        e.reason ?? "",
      ])
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard
          label="Canonical SKUs"
          value={items.length.toLocaleString()}
          sub="Active item master"
          icon={<Package className="size-4" aria-hidden />}
          tone="accent"
        />
        <MetricCard
          label="Inventory Valuation"
          value={formatMoney(summary.inventoryCostValue)}
          sub={`Est. daily sales ${formatMoney(summary.dailyRevenue)}`}
          icon={<DollarSign className="size-4" aria-hidden />}
          tone="success"
        />
        <MetricCard
          label="Average Gross Profit"
          value={summary.avgGp !== null ? `${summary.avgGp.toFixed(1)}%` : "—"}
          sub="Across priced SKUs"
          icon={<TrendingUp className="size-4" aria-hidden />}
        />
        <MetricCard
          label="Risk Exposure"
          value={formatMoney(totalRiskImpact)}
          sub={`${risks.length} alerts · ${summary.negStockCount} negative stock`}
          icon={<ShieldAlert className="size-4" aria-hidden />}
          tone="danger"
        />
      </div>

      {items.length === 0 ? (
        <PanelCard title="No data to report" description="Import an item master or load demo data to generate reports.">
          <EmptyPanel
            icon={<BarChart3 className="size-8" aria-hidden />}
            title="No data to report"
            description="Import a CSV or load the Al Madina demo dataset from Overview to generate analytics."
          />
        </PanelCard>
      ) : (
        <>
          <PanelCard
            title="Category Valuation & Margin Analysis"
            description="Stock value at cost and average GP% across departments"
            actions={
              <Button variant="secondary" size="sm" onPress={exportInventoryCsv}>
                <Download className="size-4" aria-hidden /> Export inventory CSV
              </Button>
            }
          >
            <div className="overflow-x-auto">
              <Table>
                <Table.ScrollContainer>
                  <Table.Content aria-label="Category valuation" className="min-w-[720px]">
                    <Table.Header>
                      <Table.Column isRowHeader>Category</Table.Column>
                      <Table.Column>SKUs</Table.Column>
                      <Table.Column>Stock Value</Table.Column>
                      <Table.Column>Avg GP</Table.Column>
                      <Table.Column>Share</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {catPaging.paged.map((c) => {
                        const share = summary.inventoryCostValue > 0 ? (c.value / summary.inventoryCostValue) * 100 : 0;
                        return (
                          <Table.Row key={c.name} id={c.name}>
                            <Table.Cell className="font-medium">{c.name}</Table.Cell>
                            <Table.Cell className="nums">{c.count}</Table.Cell>
                            <Table.Cell className="nums">{formatMoney(c.value)}</Table.Cell>
                            <Table.Cell className="nums">
                              {c.avgGp !== null ? `${c.avgGp.toFixed(1)}%` : "—"}
                            </Table.Cell>
                            <Table.Cell>
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-default">
                                  <div
                                    className="h-full rounded-full bg-accent"
                                    style={{ width: `${Math.max(4, share)}%` }}
                                  />
                                </div>
                                <span className="nums text-xs text-muted">{share.toFixed(0)}%</span>
                              </div>
                            </Table.Cell>
                          </Table.Row>
                        );
                      })}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
                <Table.Footer>
                  <TablePagination
                    page={catPaging.page}
                    pageCount={catPaging.pageCount}
                    total={catPaging.total}
                    pageSize={pageSize}
                    onPageChange={catPaging.setPage}
                  />
                </Table.Footer>
              </Table>
            </div>
          </PanelCard>

          <div className="grid gap-5 lg:grid-cols-2">
            <PanelCard
              title="Risk Distribution"
              description="Alerts across the 5 risk domains with estimated financial impact"
              actions={
                <Button variant="secondary" size="sm" onPress={exportRiskCsv}>
                  <Download className="size-4" aria-hidden /> Export risk CSV
                </Button>
              }
            >
              <div className="overflow-x-auto">
                <Table>
                  <Table.ScrollContainer>
                    <Table.Content aria-label="Risk distribution" className="min-w-[520px]">
                      <Table.Header>
                        <Table.Column isRowHeader>Category</Table.Column>
                        {SEVERITIES.map((s) => (
                          <Table.Column key={s}>{s}</Table.Column>
                        ))}
                        <Table.Column>Impact</Table.Column>
                      </Table.Header>
                      <Table.Body>
                        {riskByCategory.map((r) => (
                          <Table.Row key={r.category} id={r.category}>
                            <Table.Cell className="font-medium">{r.category}</Table.Cell>
                            <Table.Cell className="nums">
                              {r.critical > 0 ? <StatusChip status="Critical">{r.critical}</StatusChip> : "0"}
                            </Table.Cell>
                            <Table.Cell className="nums">
                              {r.high > 0 ? <StatusChip status="High">{r.high}</StatusChip> : "0"}
                            </Table.Cell>
                            <Table.Cell className="nums">
                              {r.medium > 0 ? <StatusChip status="Medium">{r.medium}</StatusChip> : "0"}
                            </Table.Cell>
                            <Table.Cell className="nums">{formatMoney(r.impact)}</Table.Cell>
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                </Table>
              </div>
            </PanelCard>

            <PanelCard title="Governance" description="Approvals and audit posture">
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-3">
                  <MetricCard label="Pending" value={pendingApprovals} />
                  <MetricCard label="Approved" value={approvals.filter((a) => a.status === "Approved").length} />
                  <MetricCard label="Rejected" value={approvals.filter((a) => a.status === "Rejected").length} />
                </div>
                <Separator />
                <Button variant="secondary" size="sm" fullWidth onPress={exportAuditCsv} isDisabled={auditLog.length === 0}>
                  <Download className="size-4" aria-hidden /> Export audit trail ({auditLog.length})
                </Button>
                <p className="text-xs text-muted">
                  Every consequential action retains previous value, new value, user role, timestamp, reason, and approval status.
                </p>
              </div>
            </PanelCard>
          </div>

          <PanelCard title="Top Inventory Value" description="Highest stock-value SKUs at cost">
            <div className="overflow-x-auto">
              <Table>
                <Table.ScrollContainer>
                  <Table.Content aria-label="Top inventory value" className="min-w-[720px]">
                    <Table.Header>
                      <Table.Column isRowHeader>Item</Table.Column>
                      <Table.Column>Category</Table.Column>
                      <Table.Column>Stock</Table.Column>
                      <Table.Column>Cost</Table.Column>
                      <Table.Column>Stock Value</Table.Column>
                      <Table.Column>GP</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {topValueItems.map((r) => (
                        <Table.Row key={r.item.id} id={r.item.id}>
                          <Table.Cell>
                            <span className="block font-medium">{r.item.name}</span>
                            <span className="mono text-[11px] text-muted">{r.item.barcode}</span>
                          </Table.Cell>
                          <Table.Cell className="text-muted">{r.item.category || "Uncategorised"}</Table.Cell>
                          <Table.Cell className="nums">{r.item.stock ?? "—"}</Table.Cell>
                          <Table.Cell className="nums">{formatMoney(r.item.cost)}</Table.Cell>
                          <Table.Cell className="nums font-semibold">{formatMoney(r.stockValue)}</Table.Cell>
                          <Table.Cell className="nums">{r.gp !== null ? `${r.gp.toFixed(1)}%` : "—"}</Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
              </Table>
            </div>
          </PanelCard>
        </>
      )}
    </div>
  );
}

