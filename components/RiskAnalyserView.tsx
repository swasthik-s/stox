"use client";

import { useMemo, useState } from "react";
import { Button, ListBox, Select, Tooltip } from "@heroui/react";
import { Check, Download, Wrench } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { formatMoney } from "@/lib/retail-math";
import { ModuleName, RiskCategory, RiskRecord, RiskSeverity } from "@/lib/types";
import {
  EmptyPanel,
  MetricCard,
  PanelCard,
  StatusChip,
  TablePagination,
  usePagination,
} from "@/components/ui";
import { Table } from "@heroui/react";

const PAGE_SIZE = 25;

type Props = {
  risks: RiskRecord[];
  dismissedIds: Set<string>;
  onDismiss: (riskId: string) => void;
  onNavigate: (module: ModuleName) => void;
};

const CATEGORIES: RiskCategory[] = [
  "Pricing",
  "Inventory",
  "Expiry & Wastage",
  "Purchasing",
  "Sales",
];

function riskTarget(category: string): ModuleName {
  if (category === "Pricing") return "Repricer";
  if (category === "Expiry & Wastage") return "Promotion Hub";
  if (category === "Purchasing") return "Order Creator";
  if (category === "Sales") return "Risk Analyser";
  return "Item Fixer";
}

export function RiskAnalyserView({ risks, dismissedIds, onDismiss, onNavigate }: Props) {
  const [categoryFilter, setCategoryFilter] = useState<RiskCategory | "ALL">("ALL");
  const [severityFilter, setSeverityFilter] = useState<RiskSeverity | "ALL">("ALL");

  const activeRisks = useMemo(
    () => risks.filter((r) => !dismissedIds.has(r.id)),
    [risks, dismissedIds]
  );

  const visible = useMemo(() => {
    return activeRisks.filter((r) => {
      if (categoryFilter !== "ALL" && r.category !== categoryFilter) return false;
      if (severityFilter !== "ALL" && r.severity !== severityFilter) return false;
      return true;
    });
  }, [activeRisks, categoryFilter, severityFilter]);

  const paging = usePagination(visible, PAGE_SIZE);

  function exportRisks() {
    downloadCsv(
      "stox-risk-alerts.csv",
      ["Severity", "Category", "Risk Type", "Barcode", "Item Name", "Evidence", "Financial Impact", "Suggested Action"],
      visible.map((r) => [
        r.severity,
        r.category,
        r.type,
        r.item.barcode,
        r.item.name,
        r.evidence,
        r.financialImpact !== null ? r.financialImpact.toFixed(2) : "",
        r.suggestedAction,
      ])
    );
  }

  return (
    <PanelCard
      title="AI Risk Analyser — 5-Domain Alert Queue"
      description="Monitors Pricing, Inventory, Expiry & Wastage, Purchasing, and Sales risks with evidence, financial impact, and corrective actions."
      actions={
        <>
          <Select
            aria-label="Risk category"
            className="w-52"
            value={categoryFilter}
            onChange={(k) => setCategoryFilter(k == null ? "ALL" : (k as RiskCategory))}
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                <ListBox.Item id="ALL" textValue={`All 5 risk categories (${activeRisks.length})`}>
                  All 5 risk categories ({activeRisks.length})
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                {CATEGORIES.map((c) => (
                  <ListBox.Item key={c} id={c} textValue={c}>
                    {c} ({activeRisks.filter((r) => r.category === c).length})
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
          <Select
            aria-label="Severity"
            className="w-40"
            value={severityFilter}
            onChange={(k) => setSeverityFilter(k == null ? "ALL" : (k as RiskSeverity))}
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                <ListBox.Item id="ALL" textValue="All severities">All severities<ListBox.ItemIndicator /></ListBox.Item>
                <ListBox.Item id="Critical" textValue="Critical">Critical<ListBox.ItemIndicator /></ListBox.Item>
                <ListBox.Item id="High" textValue="High">High<ListBox.ItemIndicator /></ListBox.Item>
                <ListBox.Item id="Medium" textValue="Medium">Medium<ListBox.ItemIndicator /></ListBox.Item>
              </ListBox>
            </Select.Popover>
          </Select>
          <Button variant="secondary" size="sm" onPress={exportRisks} isDisabled={visible.length === 0}>
            <Download className="size-4" aria-hidden /> Export alerts
          </Button>
        </>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {CATEGORIES.map((cat) => (
          <MetricCard
            key={cat}
            label={cat}
            value={activeRisks.filter((r) => r.category === cat).length}
            sub={`${activeRisks.filter((r) => r.category === cat && r.severity === "Critical").length} critical`}
            isActive={categoryFilter === cat}
            onPress={() => setCategoryFilter(categoryFilter === cat ? "ALL" : cat)}
          />
        ))}
      </div>

      <div className="overflow-x-auto">
        <Table>
          <Table.ScrollContainer>
            <Table.Content aria-label="Risk alerts" className="min-w-[1000px]">
              <Table.Header>
                <Table.Column>SEVERITY</Table.Column>
                <Table.Column isRowHeader>CATEGORY / TYPE</Table.Column>
                <Table.Column>ITEM</Table.Column>
                <Table.Column>EVIDENCE</Table.Column>
                <Table.Column>IMPACT</Table.Column>
                <Table.Column>SUGGESTED ACTION</Table.Column>
                <Table.Column>ACTIONS</Table.Column>
              </Table.Header>
              <Table.Body renderEmptyState={() => <EmptyPanel title="No active risks match this filter." />}>
                {paging.paged.map((r) => (
                  <Table.Row key={r.id} id={r.id}>
                    <Table.Cell>
                      <StatusChip status={r.severity} />
                    </Table.Cell>
                    <Table.Cell>
                      <span className="block font-semibold text-foreground">{r.type}</span>
                      <span className="mt-0.5 block text-[11px] text-muted">{r.category}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="block font-medium text-foreground">{r.item.name}</span>
                      <span className="mono mt-0.5 block text-[11px] text-muted">{r.item.barcode}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="block max-w-sm text-xs leading-relaxed text-muted">{r.evidence}</span>
                    </Table.Cell>
                    <Table.Cell className={`nums ${r.financialImpact ? "font-semibold text-danger" : ""}`}>
                      {formatMoney(r.financialImpact)}
                    </Table.Cell>
                    <Table.Cell>
                      <span className="block max-w-xs text-xs leading-relaxed text-muted">{r.suggestedAction}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex items-center gap-1.5">
                        <Button variant="secondary" size="sm" onPress={() => onNavigate(riskTarget(r.category))}>
                          <Wrench className="size-3.5" aria-hidden /> Open
                        </Button>
                        <Tooltip delay={300}>
                          <Button isIconOnly variant="ghost" size="sm" aria-label="Acknowledge" onPress={() => onDismiss(r.id)}>
                            <Check className="size-4" aria-hidden />
                          </Button>
                          <Tooltip.Content>Acknowledge &amp; dismiss</Tooltip.Content>
                        </Tooltip>
                      </div>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
          <Table.Footer>
            <TablePagination page={paging.page} pageCount={paging.pageCount} total={paging.total} pageSize={PAGE_SIZE} onPageChange={paging.setPage} />
          </Table.Footer>
        </Table>
      </div>
    </PanelCard>
  );
}

