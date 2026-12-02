"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  AlertDialog,
  Button,
  Card,
  SearchField,
  Table,
  Tabs,
} from "@heroui/react";
import { Boxes, Check, Download, Merge, Trash2 } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import {
  calcBundleBreakSuggestions,
  calcMarginPct,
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

type FixTab =
  | "all_items"
  | "missing_cost"
  | "missing_price"
  | "negative_stock"
  | "duplicates"
  | "similar_names"
  | "bundle_break";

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
  const [tab, setTab] = useState<FixTab>("all_items");
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);

  const missingCost = useMemo(
    () => items.filter((i) => i.cost === null || i.cost <= 0),
    [items]
  );
  const missingPrice = useMemo(
    () => items.filter((i) => i.price === null || i.price <= 0),
    [items]
  );
  const negativeStock = useMemo(() => items.filter((i) => (i.stock ?? 0) < 0), [items]);
  const bundleBreaks = useMemo(() => calcBundleBreakSuggestions(items), [items]);
  const dupBarcodes = useMemo(() => findDuplicateBarcodes(items), [items]);
  const similarNames = useMemo(() => findSimilarNames(items), [items]);

  // Built only while a search is active: 300k haystack strings on every sync
  // batch would stall the page while the catalogue streams in.
  const searchIndex = useMemo(() => {
    if (!deferredQuery.trim()) return null;
    const index = new Array<string>(items.length);
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      index[i] = `${item.name} ${item.barcode} ${item.itemNumber ?? ""} ${
        item.brand ?? ""
      } ${item.category}`.toLowerCase();
    }
    return index;
  }, [items, deferredQuery]);

  const scoped = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    if (!q || !searchIndex) return items;
    const out: Item[] = [];
    for (let i = 0; i < items.length; i += 1) {
      if (searchIndex[i].includes(q)) out.push(items[i]);
    }
    return out;
  }, [items, searchIndex, deferredQuery]);

  const allPaging = usePagination(scoped, PAGE_SIZE);
  const costPaging = usePagination(missingCost, PAGE_SIZE);
  const pricePaging = usePagination(missingPrice, PAGE_SIZE);
  const stockPaging = usePagination(negativeStock, PAGE_SIZE);
  const bundlePaging = usePagination(bundleBreaks, PAGE_SIZE);

  function exportCleanCsv() {
    downloadCsv(
      "stox-item-fixer-export.csv",
      [
        "Item Number",
        "Barcode",
        "Item Name",
        "Brand",
        "Category",
        "Base Unit",
        "Stock",
        "Cost",
        "WAC",
        "Selling Price",
        "GP %",
      ],
      items.map((i) => [
        i.itemNumber ?? "",
        i.barcode,
        i.name,
        i.brand ?? "",
        i.category,
        i.baseUnit ?? "PCS",
        i.stock ?? "",
        i.cost ?? "",
        i.wac ?? "",
        i.price ?? "",
        calcMarginPct(i.cost, i.price)?.toFixed(2) ?? "",
      ])
    );
  }

  const filtering = query !== deferredQuery;

  return (
    <PanelCard
      title="AI Item Fixer — Data Quality over the live item master"
      description="Every module shares one live catalogue. Search any SKU, fix cost, price or stock inline, and clean duplicates before they reach pricing."
      actions={
        <Button variant="secondary" size="sm" onPress={exportCleanCsv} isDisabled={items.length === 0}>
          <Download className="size-4" aria-hidden /> Export CSV
        </Button>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        <MetricCard
          label="All Items"
          value={items.length}
          sub="Live item master"
          isActive={tab === "all_items"}
          onPress={() => setTab("all_items")}
        />
        <MetricCard
          label="Missing Cost"
          value={missingCost.length}
          sub="Blocks GP calc"
          isActive={tab === "missing_cost"}
          onPress={() => setTab("missing_cost")}
        />
        <MetricCard
          label="Missing Price"
          value={missingPrice.length}
          sub="No shelf price"
          isActive={tab === "missing_price"}
          onPress={() => setTab("missing_price")}
        />
        <MetricCard
          label="Negative Stock"
          value={negativeStock.length}
          sub="All negative balances"
          isActive={tab === "negative_stock"}
          onPress={() => setTab("negative_stock")}
        />
        <MetricCard
          label="Duplicate Barcodes"
          value={dupBarcodes.size}
          sub="Exact collisions"
          isActive={tab === "duplicates"}
          onPress={() => setTab("duplicates")}
        />
        <MetricCard
          label="Similar Descriptions"
          value={similarNames.size}
          sub="Potential dup SKUs"
          isActive={tab === "similar_names"}
          onPress={() => setTab("similar_names")}
        />
        <MetricCard
          label="Bundle Break"
          value={bundleBreaks.length}
          sub="Negative PCS w/ Outer"
          isActive={tab === "bundle_break"}
          onPress={() => setTab("bundle_break")}
        />
      </div>

      <Tabs
        selectedKey={tab}
        onSelectionChange={(k) => setTab(k as FixTab)}
        className="w-full"
      >
        <div className="tabs-scroller -mx-1 px-1 pb-1">
          <Tabs.ListContainer>
            <Tabs.List aria-label="Item Fixer workflows" className="min-w-max">
              <Tabs.Tab id="all_items">All Items<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="missing_cost">Missing Cost<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="missing_price">Missing Price<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="negative_stock">Negative Stock<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="duplicates">Duplicate Barcodes<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="similar_names">Similar Descriptions<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="bundle_break">Bundle Break<Tabs.Indicator /></Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
        </div>

        {items.length === 0 ? (
          <div className="mt-4">
            <EmptyPanel title="The live item master is still loading — every module fills from the same store." />
          </div>
        ) : (
          <>
            <Tabs.Panel id="all_items" className="mt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <SearchField
                  aria-label="Search all catalogue items"
                  value={query}
                  onChange={setQuery}
                  className="w-full sm:w-80"
                >
                  <SearchField.Group>
                    <SearchField.SearchIcon />
                    <SearchField.Input placeholder="Search name, barcode, SKU, category" />
                    <SearchField.ClearButton />
                  </SearchField.Group>
                </SearchField>
                <span className="nums text-xs text-muted">
                  {filtering
                    ? "Filtering…"
                    : `${scoped.length.toLocaleString()} of ${items.length.toLocaleString()} SKUs`}
                </span>
              </div>
              <AllItemsTable paging={allPaging} onUpdateItem={onUpdateItem} />
            </Tabs.Panel>

            <Tabs.Panel id="missing_cost" className="mt-4">
              <IssueTable tab="missing_cost" paging={costPaging} onUpdateItem={onUpdateItem} />
            </Tabs.Panel>

            <Tabs.Panel id="missing_price" className="mt-4">
              <IssueTable tab="missing_price" paging={pricePaging} onUpdateItem={onUpdateItem} />
            </Tabs.Panel>

            <Tabs.Panel id="negative_stock" className="mt-4">
              <IssueTable
                tab="negative_stock"
                paging={stockPaging}
                onUpdateItem={onUpdateItem}
                onRequestStockFix={onRequestStockFix}
              />
            </Tabs.Panel>

            <Tabs.Panel id="duplicates" className="mt-4">
              <DupGroups
                groups={dupBarcodes}
                kind="Barcode"
                onRequestMerge={onRequestMerge}
                onRequestDelete={onRequestDelete}
              />
            </Tabs.Panel>

            <Tabs.Panel id="similar_names" className="mt-4">
              <DupGroups
                groups={similarNames}
                kind="Normalized Name"
                onRequestMerge={onRequestMerge}
                onRequestDelete={onRequestDelete}
              />
            </Tabs.Panel>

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
                            <Table.Cell className="nums font-semibold text-danger">
                              {b.item.stock} PCS
                            </Table.Cell>
                            <Table.Cell className="nums">{b.item.outerStock} OUTER</Table.Cell>
                            <Table.Cell className="nums">
                              1 OUTER = {b.item.conversionFactor} PCS
                            </Table.Cell>
                            <Table.Cell>
                              <span className="block font-semibold">
                                Break {b.bundlesToBreak} OUTER
                              </span>
                              <span className="text-[11px] text-muted">+{b.piecesAdded} PCS</span>
                            </Table.Cell>
                            <Table.Cell>
                              <span className="block font-semibold nums">{b.resultingPcsStock} PCS</span>
                              <span className="text-[11px] text-muted nums">
                                {b.remainingOuterStock} OUTER left
                              </span>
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
                    <TablePagination
                      page={bundlePaging.page}
                      pageCount={bundlePaging.pageCount}
                      total={bundlePaging.total}
                      pageSize={PAGE_SIZE}
                      onPageChange={bundlePaging.setPage}
                    />
                  </Table.Footer>
                </Table>
              </div>
            </Tabs.Panel>
          </>
        )}
      </Tabs>
    </PanelCard>
  );
}

function AllItemsTable({
  paging,
  onUpdateItem,
}: {
  paging: ReturnType<typeof usePagination<Item>>;
  onUpdateItem: (id: string, patch: Partial<Item>, reason?: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <Table.ScrollContainer>
          <Table.Content aria-label="All catalogue items" className="min-w-[900px]">
            <Table.Header>
              <Table.Column isRowHeader>ITEM / BARCODE</Table.Column>
              <Table.Column>UNIT</Table.Column>
              <Table.Column>STOCK</Table.Column>
              <Table.Column>COST (AED)</Table.Column>
              <Table.Column>PRICE (AED)</Table.Column>
              <Table.Column>GP %</Table.Column>
            </Table.Header>
            <Table.Body
              renderEmptyState={() => (
                <EmptyPanel title="No items match this search." />
              )}
            >
              {paging.paged.map((i) => {
                const gp = calcMarginPct(i.cost, i.price);
                return (
                  <Table.Row key={i.id} id={i.id}>
                    <Table.Cell>
                      <span className="block font-semibold">{i.name}</span>
                      <span className="mono text-[11px] text-muted">
                        {i.barcode || i.itemNumber || "—"}
                      </span>
                    </Table.Cell>
                    <Table.Cell>{i.baseUnit ?? "PCS"}</Table.Cell>
                    <Table.Cell>
                      <CellNumberInput
                        aria-label={`Stock for ${i.name}`}
                        value={i.stock}
                        isInvalid={(i.stock ?? 0) < 0}
                        onValueChange={(v) =>
                          onUpdateItem(i.id, { stock: v }, "Stock edited in Item Fixer")
                        }
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <CellNumberInput
                        aria-label={`Cost for ${i.name}`}
                        value={i.cost}
                        step={0.01}
                        onValueChange={(v) =>
                          onUpdateItem(i.id, { cost: v }, "Cost edited in Item Fixer")
                        }
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <CellNumberInput
                        aria-label={`Price for ${i.name}`}
                        value={i.price}
                        step={0.01}
                        onValueChange={(v) =>
                          onUpdateItem(i.id, { price: v }, "Selling price edited in Item Fixer")
                        }
                      />
                    </Table.Cell>
                    <Table.Cell
                      className={`nums ${
                        gp !== null && gp < 0 ? "font-semibold text-danger" : ""
                      }`}
                    >
                      {gp === null ? "—" : `${gp.toFixed(1)}%`}
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
        <Table.Footer>
          <TablePagination
            page={paging.page}
            pageCount={paging.pageCount}
            total={paging.total}
            pageSize={PAGE_SIZE}
            onPageChange={paging.setPage}
          />
        </Table.Footer>
      </Table>
    </div>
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
                                        This queues a removal request for approval:{" "}
                                        <strong className="text-foreground">{i.name}</strong>{" "}
                                        (barcode <span className="mono">{i.barcode}</span>) would be
                                        removed from the canonical item master once an approver
                                        accepts. Use <strong>Propose Merge (Approval)</strong>{" "}
                                        instead to combine stock into a single SKU.
                                      </p>
                                    </AlertDialog.Body>
                                    <AlertDialog.Footer>
                                      <Button slot="close" variant="tertiary">
                                        Cancel
                                      </Button>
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
  tab: "missing_cost" | "missing_price" | "negative_stock";
  paging: ReturnType<typeof usePagination<Item>>;
  onUpdateItem: (id: string, patch: Partial<Item>, reason?: string) => void;
  onRequestStockFix?: (item: Item, newStock: number) => void;
}) {
  const editingPrice = tab === "missing_price";

  return (
    <div className="overflow-x-auto">
      <Table>
        <Table.ScrollContainer>
          <Table.Content
            aria-label={
              tab === "missing_cost"
                ? "Missing cost"
                : tab === "missing_price"
                  ? "Missing price"
                  : "Negative stock"
            }
            className="min-w-[800px]"
          >
            <Table.Header>
              <Table.Column isRowHeader>ITEM / BARCODE</Table.Column>
              <Table.Column>STOCK</Table.Column>
              <Table.Column>COST (AED)</Table.Column>
              <Table.Column>PRICE (AED)</Table.Column>
              <Table.Column>QUICK FIX</Table.Column>
            </Table.Header>
            <Table.Body
              renderEmptyState={() => <EmptyPanel title="No issues in this category." />}
            >
              {paging.paged.map((i) => (
                <Table.Row key={i.id} id={i.id}>
                  <Table.Cell>
                    <span className="block font-semibold">{i.name}</span>
                    <span className="mono text-[11px] text-muted">{i.barcode}</span>
                  </Table.Cell>
                  <Table.Cell>
                    {editingPrice ? (
                      <span className="nums">{i.stock ?? "—"}</span>
                    ) : (
                      <CellNumberInput
                        aria-label={`Stock for ${i.name}`}
                        value={i.stock}
                        isInvalid={(i.stock ?? 0) < 0}
                        onValueChange={(v) =>
                          onUpdateItem(i.id, { stock: v }, "Updated stock in Item Fixer")
                        }
                      />
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    {editingPrice ? (
                      <span className="nums">{formatMoney(i.cost)}</span>
                    ) : (
                      <CellNumberInput
                        aria-label={`Cost for ${i.name}`}
                        value={i.cost}
                        step={0.01}
                        onValueChange={(v) =>
                          onUpdateItem(i.id, { cost: v }, "Updated cost in Item Fixer")
                        }
                      />
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    {editingPrice ? (
                      <CellNumberInput
                        aria-label={`Price for ${i.name}`}
                        value={i.price}
                        step={0.01}
                        onValueChange={(v) =>
                          onUpdateItem(i.id, { price: v }, "Updated selling price in Item Fixer")
                        }
                      />
                    ) : (
                      <span className="nums">{formatMoney(i.price)}</span>
                    )}
                  </Table.Cell>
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
          <TablePagination
            page={paging.page}
            pageCount={paging.pageCount}
            total={paging.total}
            pageSize={PAGE_SIZE}
            onPageChange={paging.setPage}
          />
        </Table.Footer>
      </Table>
    </div>
  );
}
