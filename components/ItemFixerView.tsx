"use client";

import { useMemo, useState } from "react";
import {
  AlertDialog,
  Button,
  Card,
  Tabs,
} from "@heroui/react";
import { Boxes, Check, Download, Merge, Trash2 } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import {
  calcBundleBreakSuggestions,
  findDuplicateBarcodes,
  findSimilarNames,
  formatMoney,
} from "@/lib/retail-math";
import { Item } from "@/lib/types";
import {
  CellNumberInput,
  EmptyPanel,
  MetricCard,
  PanelCard,
  TablePagination,
  usePagination,
} from "@/components/ui";
import { Table } from "@heroui/react";

type FixTab =
  | "bundle_break"
  | "duplicates"
  | "similar_names"
  | "unit_validation"
  | "missing_cost"
  | "negative_stock";

type Props = {
  items: Item[];
  onUpdateItem: (id: string, patch: Partial<Item>, reason?: string) => void;
  onRequestDelete: (item: Item) => void;
  onRequestMerge: (keep: Item, remove: Item) => void;
  onRequestBundleBreak: (item: Item, bundlesToBreak: number) => void;
  onRequestStockFix: (item: Item, newStock: number) => void;
};

const PAGE_SIZE = 25;

export function ItemFixerView({
  items,
  onUpdateItem,
  onRequestDelete,
  onRequestMerge,
  onRequestBundleBreak,
  onRequestStockFix,
}: Props) {
  const [tab, setTab] = useState<FixTab>("bundle_break");

  const bundleBreaks = useMemo(() => calcBundleBreakSuggestions(items), [items]);
  const dupBarcodes = useMemo(() => findDuplicateBarcodes(items), [items]);
  const similarNames = useMemo(() => findSimilarNames(items), [items]);
  const missingCost = useMemo(
    () => items.filter((i) => i.cost === null || i.cost <= 0),
    [items]
  );
  const negativeStock = useMemo(() => items.filter((i) => (i.stock ?? 0) < 0), [items]);
  const unitIssues = useMemo(
    () =>
      items.filter(
        (i) =>
          (i.purchaseUnit === "OUTER" && (!i.conversionFactor || i.conversionFactor <= 1)) ||
          (i.extraBarcodes && i.extraBarcodes.length > 1)
      ),
    [items]
  );

  const bundlePaging = usePagination(bundleBreaks, PAGE_SIZE);
  const issuePaging = usePagination(
    tab === "missing_cost" ? missingCost : negativeStock,
    PAGE_SIZE
  );
  const unitPaging = usePagination(unitIssues, PAGE_SIZE);

  function exportCleanCsv() {
    downloadCsv(
      "stox-item-fixer-export.csv",
      ["Item Number", "Barcode", "Item Name", "Category", "Base Unit", "Conversion", "Stock", "Outer Stock", "Cost", "Price"],
      items.map((i) => [
        i.itemNumber ?? "",
        i.barcode,
        i.name,
        i.category,
        i.baseUnit ?? "PCS",
        i.conversionFactor ?? 1,
        i.stock ?? "",
        i.outerStock ?? "",
        i.cost ?? "",
        i.price ?? "",
      ])
    );
  }


  return (
    <PanelCard
      title="AI Item Fixer — Data Quality & Bundle Break Engine"
      description="Detects duplicates, multi-barcode relationships, unit conversion anomalies, and negative stock resolvable via Bundle Break Intelligence."
      actions={
        <Button variant="secondary" size="sm" onPress={exportCleanCsv} isDisabled={items.length === 0}>
          <Download className="size-4" aria-hidden /> Export CSV
        </Button>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <MetricCard label="Bundle Break" value={bundleBreaks.length} sub="Negative PCS w/ Outer" isActive={tab === "bundle_break"} onPress={() => setTab("bundle_break")} />
        <MetricCard label="Duplicate Barcodes" value={dupBarcodes.size} sub="Exact collisions" isActive={tab === "duplicates"} onPress={() => setTab("duplicates")} />
        <MetricCard label="Similar Descriptions" value={similarNames.size} sub="Potential dup SKUs" isActive={tab === "similar_names"} onPress={() => setTab("similar_names")} />
        <MetricCard label="Multi-Barcode / Units" value={unitIssues.length} sub="Outer/Inner/PCS links" isActive={tab === "unit_validation"} onPress={() => setTab("unit_validation")} />
        <MetricCard label="Missing Cost" value={missingCost.length} sub="Blocks GP calc" isActive={tab === "missing_cost"} onPress={() => setTab("missing_cost")} />
        <MetricCard label="Negative Stock" value={negativeStock.length} sub="All negative balances" isActive={tab === "negative_stock"} onPress={() => setTab("negative_stock")} />
      </div>

      <Tabs
        selectedKey={tab}
        onSelectionChange={(k) => setTab(k as FixTab)}
        className="w-full"
      >
        <div className="tabs-scroller -mx-1 px-1 pb-1">
          <Tabs.ListContainer>
            <Tabs.List aria-label="Item Fixer workflows" className="min-w-max">
            <Tabs.Tab id="bundle_break">Bundle Break<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="duplicates">Duplicate Barcodes<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="similar_names">Similar Descriptions<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="unit_validation">Multi-Barcode / Units<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="missing_cost">Missing Cost<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="negative_stock">Negative Stock<Tabs.Indicator /></Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
        </div>

        {items.length === 0 ? (
          <div className="mt-4">
            <EmptyPanel title="Import data or load the sample dataset to run Item Fixer." />
          </div>
        ) : (
          <>
            {/* Bundle Break */}
            <Tabs.Panel id="bundle_break" className="mt-4">
              <div className="overflow-x-auto">
                <Table>
                  <Table.ScrollContainer>
                    <Table.Content aria-label="Bundle break suggestions" className="min-w-[960px]">
                      <Table.Header>
                        <Table.Column isRowHeader>ITEM / BARCODE</Table.Column>
                        <Table.Column>CURRENT PCS</Table.Column>
                        <Table.Column>OUTER STOCK</Table.Column>
                        <Table.Column>CONV. FACTOR</Table.Column>
                        <Table.Column>SUGGESTED BREAK</Table.Column>
                        <Table.Column>RESULTING STOCK</Table.Column>
                        <Table.Column>COST RECONCILED</Table.Column>
                        <Table.Column>ACTION</Table.Column>
                      </Table.Header>
                      <Table.Body
                        renderEmptyState={() => (
                          <EmptyPanel title="No negative-PCS items with available outer-pack stock detected." />
                        )}
                      >
                        {bundlePaging.paged.map((b) => (
                          <Table.Row key={b.item.id} id={b.item.id}>
                            <Table.Cell>
                              <span className="block font-semibold text-foreground">{b.item.name}</span>
                              <span className="mono text-[11px] text-muted">{b.item.barcode}</span>
                            </Table.Cell>
                            <Table.Cell className="nums font-semibold text-danger">{b.item.stock} PCS</Table.Cell>
                            <Table.Cell className="nums">{b.item.outerStock} OUTER</Table.Cell>
                            <Table.Cell className="nums">1 OUTER = {b.item.conversionFactor} PCS</Table.Cell>
                            <Table.Cell>
                              <span className="block font-semibold">Break {b.bundlesToBreak} OUTER</span>
                              <span className="text-[11px] text-muted">+{b.piecesAdded} PCS</span>
                            </Table.Cell>
                            <Table.Cell>
                              <span className="block font-semibold nums">{b.resultingPcsStock} PCS</span>
                              <span className="text-[11px] text-muted nums">{b.remainingOuterStock} OUTER left</span>
                            </Table.Cell>
                            <Table.Cell className="nums">{formatMoney(b.totalCostReconciled)}</Table.Cell>
                            <Table.Cell>
                              <Button size="sm" onPress={() => onRequestBundleBreak(b.item, b.bundlesToBreak)}>
                                <Boxes className="size-4" aria-hidden /> Queue Bundle Break
                              </Button>
                            </Table.Cell>
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                  <Table.Footer>
                    <TablePagination page={bundlePaging.page} pageCount={bundlePaging.pageCount} total={bundlePaging.total} pageSize={PAGE_SIZE} onPageChange={bundlePaging.setPage} />
                  </Table.Footer>
                </Table>
              </div>
            </Tabs.Panel>

            {/* Duplicates + similar */}
            <Tabs.Panel id="duplicates" className="mt-4">
              <DupGroups groups={dupBarcodes} kind="Barcode" onRequestMerge={onRequestMerge} onRequestDelete={onRequestDelete} />
            </Tabs.Panel>
            <Tabs.Panel id="similar_names" className="mt-4">
              <DupGroups groups={similarNames} kind="Normalized Name" onRequestMerge={onRequestMerge} onRequestDelete={onRequestDelete} />
            </Tabs.Panel>

            {/* Unit validation */}
            <Tabs.Panel id="unit_validation" className="mt-4">
              <div className="overflow-x-auto">
                <Table>
                  <Table.ScrollContainer>
                    <Table.Content aria-label="Unit validation" className="min-w-[800px]">
                      <Table.Header>
                        <Table.Column isRowHeader>ITEM</Table.Column>
                        <Table.Column>BASE UNIT</Table.Column>
                        <Table.Column>PURCHASE UNIT</Table.Column>
                        <Table.Column>CONVERSION</Table.Column>
                        <Table.Column>LINKED BARCODES</Table.Column>
                      </Table.Header>
                      <Table.Body renderEmptyState={() => <EmptyPanel title="All unit conversions and multi-barcode links look valid." />}>
                        {unitPaging.paged.map((i) => (
                          <Table.Row key={i.id} id={i.id}>
                            <Table.Cell>
                              <span className="block font-semibold">{i.name}</span>
                              <span className="mono text-[11px] text-muted">{i.barcode}</span>
                            </Table.Cell>
                            <Table.Cell>{i.baseUnit ?? "PCS"}</Table.Cell>
                            <Table.Cell>{i.purchaseUnit ?? "PCS"}</Table.Cell>
                            <Table.Cell>
                              <CellNumberInput
                                aria-label={`Conversion factor for ${i.name}`}
                                value={i.conversionFactor ?? 1}
                                min={1}
                                onValueChange={(v) => onUpdateItem(i.id, { conversionFactor: Math.max(1, v ?? 1) }, "Updated unit conversion factor")}
                              />
                            </Table.Cell>
                            <Table.Cell>
                              {i.extraBarcodes && i.extraBarcodes.length > 0 ? (
                                <div className="flex flex-col gap-0.5">
                                  {i.extraBarcodes.map((b) => (
                                    <span key={b.barcode} className="mono text-[10px] text-muted">
                                      {b.unit}: {b.barcode} (×{b.conversionToBase})
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="mono text-[10px] text-muted">{i.barcode} (Primary PCS)</span>
                              )}
                            </Table.Cell>
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                  <Table.Footer>
                    <TablePagination page={unitPaging.page} pageCount={unitPaging.pageCount} total={unitPaging.total} pageSize={PAGE_SIZE} onPageChange={unitPaging.setPage} />
                  </Table.Footer>
                </Table>
              </div>
            </Tabs.Panel>

            {/* Missing cost + negative stock */}
            <Tabs.Panel id="missing_cost" className="mt-4">
              <IssueTable tab="missing_cost" paging={issuePaging} onUpdateItem={onUpdateItem} />
            </Tabs.Panel>
            <Tabs.Panel id="negative_stock" className="mt-4">
              <IssueTable tab="negative_stock" paging={issuePaging} onUpdateItem={onUpdateItem} onRequestStockFix={onRequestStockFix} />
            </Tabs.Panel>
          </>
        )}
      </Tabs>
    </PanelCard>
  );
}

function DupGroups({
  groups,
  kind,
  onRequestMerge,
  onRequestDelete,
}: {
  groups: Map<string, Item[]>;
  kind: string;
  onRequestMerge: (keep: Item, remove: Item) => void;
  onRequestDelete: (item: Item) => void;
}) {
  if (groups.size === 0) {
    return <EmptyPanel title="No duplicate groups detected." />;
  }
  return (
    <div className="flex flex-col gap-4">
      {Array.from(groups.entries()).map(([key, group]) => (
        <Card key={key} className="overflow-hidden">
          <Card.Header className="flex flex-row items-center justify-between gap-3 border-b border-separator bg-surface-secondary py-3">
            <span className="mono text-xs font-medium text-foreground">
              {kind}: <span className="font-bold">{key}</span>{" "}
              <span className="text-muted">({group.length} records)</span>
            </span>
            <Button
              variant="secondary"
              size="sm"
              onPress={() => {
                const [keep, ...rest] = group;
                rest.forEach((r) => onRequestMerge(keep, r));
              }}
            >
              <Merge className="size-4" aria-hidden /> Propose Merge (Approval)
            </Button>
          </Card.Header>
          <Card.Content className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <Table.ScrollContainer>
                  <Table.Content aria-label={`Duplicate group ${key}`} className="min-w-[640px]">
                    <Table.Header>
                      <Table.Column>ITEM NO</Table.Column>
                      <Table.Column>BARCODE</Table.Column>
                      <Table.Column isRowHeader>NAME</Table.Column>
                      <Table.Column>STOCK</Table.Column>
                      <Table.Column>COST</Table.Column>
                      <Table.Column>PRICE</Table.Column>
                      <Table.Column>ACTION</Table.Column>
                    </Table.Header>
                    <Table.Body>
                      {group.map((i) => (
                        <Table.Row key={i.id} id={i.id}>
                          <Table.Cell className="mono text-xs">{i.itemNumber ?? "—"}</Table.Cell>
                          <Table.Cell className="mono text-xs">{i.barcode}</Table.Cell>
                          <Table.Cell className="font-medium">{i.name}</Table.Cell>
                          <Table.Cell className="nums">{i.stock ?? "—"}</Table.Cell>
                          <Table.Cell className="nums">{formatMoney(i.cost)}</Table.Cell>
                          <Table.Cell className="nums">{formatMoney(i.price)}</Table.Cell>
                          <Table.Cell>
                            <AlertDialog>
                              <Button variant="danger-soft" size="sm">
                                <Trash2 className="size-3.5" aria-hidden /> Remove
                              </Button>
                              <AlertDialog.Backdrop>
                                <AlertDialog.Container>
                                  <AlertDialog.Dialog className="sm:max-w-[420px]">
                                    <AlertDialog.CloseTrigger />
                                    <AlertDialog.Header>
                                      <AlertDialog.Icon status="danger" />
                                      <AlertDialog.Heading>Request SKU removal?</AlertDialog.Heading>
                                    </AlertDialog.Header>
                                    <AlertDialog.Body>
                                      <p className="text-sm text-muted">
                                        This queues a removal request for approval: <strong className="text-foreground">{i.name}</strong>{" "}
                                        (barcode <span className="mono">{i.barcode}</span>) would be removed from the canonical item master once an approver accepts.
                                        Use <strong>Propose Merge (Approval)</strong> instead to combine stock into a single SKU.
                                      </p>
                                    </AlertDialog.Body>
                                    <AlertDialog.Footer>
                                      <Button slot="close" variant="tertiary">Cancel</Button>
                                      <Button slot="close" variant="danger" onPress={() => onRequestDelete(i)}>
                                        Queue removal
                                      </Button>
                                    </AlertDialog.Footer>
                                  </AlertDialog.Dialog>
                                </AlertDialog.Container>
                              </AlertDialog.Backdrop>
                            </AlertDialog>
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table.Content>
                </Table.ScrollContainer>
              </Table>
            </div>
          </Card.Content>
        </Card>
      ))}
    </div>
  );
}

function IssueTable({
  tab,
  paging,
  onUpdateItem,
  onRequestStockFix,
}: {
  tab: FixTab;
  paging: ReturnType<typeof usePagination<Item>>;
  onUpdateItem: (id: string, patch: Partial<Item>, reason?: string) => void;
  onRequestStockFix?: (item: Item, newStock: number) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <Table.ScrollContainer>
          <Table.Content aria-label={tab === "missing_cost" ? "Missing cost" : "Negative stock"} className="min-w-[800px]">
            <Table.Header>
              <Table.Column isRowHeader>ITEM / BARCODE</Table.Column>
              <Table.Column>STOCK</Table.Column>
              <Table.Column>COST (AED)</Table.Column>
              <Table.Column>PRICE (AED)</Table.Column>
              <Table.Column>QUICK FIX</Table.Column>
            </Table.Header>
            <Table.Body renderEmptyState={() => <EmptyPanel title="No issues in this category." />}>
              {paging.paged.map((i) => (
                <Table.Row key={i.id} id={i.id}>
                  <Table.Cell>
                    <span className="block font-semibold">{i.name}</span>
                    <span className="mono text-[11px] text-muted">{i.barcode}</span>
                  </Table.Cell>
                  <Table.Cell>
                    <CellNumberInput
                      aria-label={`Stock for ${i.name}`}
                      value={i.stock}
                      isInvalid={(i.stock ?? 0) < 0}
                      onValueChange={(v) => onUpdateItem(i.id, { stock: v }, "Updated stock in Item Fixer")}
                    />
                  </Table.Cell>
                  <Table.Cell>
                    <CellNumberInput
                      aria-label={`Cost for ${i.name}`}
                      value={i.cost}
                      step={0.01}
                      onValueChange={(v) => onUpdateItem(i.id, { cost: v }, "Updated cost in Item Fixer")}
                    />
                  </Table.Cell>
                  <Table.Cell className="nums">{formatMoney(i.price)}</Table.Cell>
                  <Table.Cell>
                    {tab === "negative_stock" && onRequestStockFix && (
                      <Button variant="secondary" size="sm" onPress={() => onRequestStockFix(i, 0)}>
                        <Check className="size-4" aria-hidden /> Reset to 0 (Approval)
                      </Button>
                    )}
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
  );
}




