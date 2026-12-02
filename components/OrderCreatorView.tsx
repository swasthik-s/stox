"use client";

import { useMemo, useState } from "react";
import { Button, Card, Label, ListBox, NumberField, Select, Switch } from "@heroui/react";
import { CheckCircle2, Download } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { calcReplenishment, formatMoney } from "@/lib/retail-math";
import { Item } from "@/lib/types";
import { CellNumberInput, EmptyPanel, PanelCard, TablePagination, usePagination } from "@/components/ui";
import { Table } from "@heroui/react";

const PAGE_SIZE = 25;

type Props = {
  items: Item[];
  onUpdateItem: (id: string, patch: Partial<Item>, reason?: string) => void;
  onSubmitPoApproval: (
    supplier: string,
    totalUnits: number,
    totalCost: number,
    lines: { itemId: string; qty: number }[]
  ) => void;
};

export function OrderCreatorView({ items, onUpdateItem, onSubmitPoApproval }: Props) {
  const [leadTimeDays, setLeadTimeDays] = useState(3);
  const [safetyDays, setSafetyDays] = useState(2);
  const [coverDays, setCoverDays] = useState(7);
  const [supplierFilter, setSupplierFilter] = useState("ALL");
  const [onlyNeedsOrder, setOnlyNeedsOrder] = useState(true);
  const [qtyOverrides, setQtyOverrides] = useState<Record<string, number>>({});

  const lt = Math.max(0, leadTimeDays || 0);
  const sf = Math.max(0, safetyDays || 0);
  const cv = Math.max(1, coverDays || 1);

  const suppliers = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.supplierName?.trim()) set.add(i.supplierName.trim());
    });
    return Array.from(set).sort();
  }, [items]);

  const planRows = useMemo(() => {
    return items
      .filter((i) => supplierFilter === "ALL" || (i.supplierName ?? "Unassigned") === supplierFilter)
      .map((item) => {
        const stock = item.stock ?? 0;
        const openPoQty = item.openPoQty ?? 0;
        const dailySales =
          item.dailySales ?? (item.sales30d ? Number((item.sales30d / 30).toFixed(2)) : 0);
        const packSize = item.packSize && item.packSize > 0 ? item.packSize : 1;
        const moq = item.moq && item.moq > 0 ? item.moq : 1;
        const calc = calcReplenishment({ stock, openPoQty, dailySales, leadTimeDays: lt, safetyDays: sf, coverDays: cv, packSize, moq });
        const finalQty = qtyOverrides[item.id] !== undefined ? qtyOverrides[item.id] : calc.orderQty;
        const lineCost = item.cost !== null && item.cost > 0 ? finalQty * item.cost : null;
        return { item, stock, openPoQty, dailySales, packSize, moq, ...calc, finalQty, lineCost };
      });
  }, [items, supplierFilter, lt, sf, cv, qtyOverrides]);

  const visible = useMemo(() => {
    if (!onlyNeedsOrder) return planRows;
    return planRows.filter((r) => r.needsOrder || r.finalQty > 0);
  }, [planRows, onlyNeedsOrder]);

  const paging = usePagination(visible, PAGE_SIZE);

  const totalOrderUnits = visible.reduce((s, r) => s + r.finalQty, 0);
  const totalOrderValue = visible.reduce((s, r) => s + (r.lineCost ?? 0), 0);

  function exportPurchaseOrder() {
    const lines = visible.filter((r) => r.finalQty > 0);
    downloadCsv(
      "stox-purchase-order-draft.csv",
      ["Supplier", "Item Number", "Barcode", "Item Name", "On Hand", "Open PO", "7d/30d Sales", "Daily Avg", "MOQ", "Pack Size", "Order Qty", "Unit Cost", "Est. Total"],
      lines.map((r) => [
        r.item.supplierName ?? "Unassigned",
        r.item.itemNumber ?? "",
        r.item.barcode,
        r.item.name,
        r.stock,
        r.openPoQty,
        `${r.item.sales7d ?? 0}/${r.item.sales30d ?? 0}`,
        r.dailySales,
        r.moq,
        r.packSize,
        r.finalQty,
        r.item.cost ?? "",
        r.lineCost !== null ? r.lineCost.toFixed(2) : "",
      ])
    );
  }

  return (
    <PanelCard
      title="AI Order Creator — Demand & Supplier Replenishment"
      description="Reorder Point = Avg Daily Sales × Lead Time + Safety Stock. Deducts confirmed Open POs and enforces supplier MOQ & pack-size multiples."
      actions={
        <>
          <Button
            size="sm"
            isDisabled={totalOrderUnits === 0}
            onPress={() =>
              onSubmitPoApproval(
                supplierFilter === "ALL" ? "Multi-Supplier Draft" : supplierFilter,
                totalOrderUnits,
                totalOrderValue,
                visible
                  .filter((r) => r.finalQty > 0)
                  .map((r) => ({ itemId: r.item.id, qty: r.finalQty }))
              )
            }
          >
            <CheckCircle2 className="size-4" aria-hidden /> Submit PO for Approval
          </Button>
          <Button variant="secondary" size="sm" onPress={exportPurchaseOrder} isDisabled={totalOrderUnits === 0}>
            <Download className="size-4" aria-hidden /> Export PO ({totalOrderUnits} units)
          </Button>
        </>
      }
    >
      <Card variant="secondary" className="mb-4 p-4">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <div className="w-48">
            <Select aria-label="Supplier" value={supplierFilter} onChange={(k) => setSupplierFilter(k == null ? "ALL" : String(k))}>
              <Label>Supplier</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  <ListBox.Item id="ALL" textValue="All suppliers">All suppliers<ListBox.ItemIndicator /></ListBox.Item>
                  {suppliers.map((s) => (
                    <ListBox.Item key={s} id={s} textValue={s}>{s}<ListBox.ItemIndicator /></ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>
          <NumberField aria-label="Lead time days" className="w-28" minValue={0} value={leadTimeDays} onChange={(v) => setLeadTimeDays(v ?? 0)}>
            <Label>Lead time (d)</Label>
            <NumberField.Group><NumberField.Input /></NumberField.Group>
          </NumberField>
          <NumberField aria-label="Safety days" className="w-28" minValue={0} value={safetyDays} onChange={(v) => setSafetyDays(v ?? 0)}>
            <Label>Safety (d)</Label>
            <NumberField.Group><NumberField.Input /></NumberField.Group>
          </NumberField>
          <NumberField aria-label="Cover days" className="w-28" minValue={1} value={coverDays} onChange={(v) => setCoverDays(v ?? 1)}>
            <Label>Cover (d)</Label>
            <NumberField.Group><NumberField.Input /></NumberField.Group>
          </NumberField>
          <Switch isSelected={onlyNeedsOrder} onChange={setOnlyNeedsOrder}>
            <Switch.Content>
              <Switch.Control><Switch.Thumb /></Switch.Control>
              <span className="text-sm font-medium">Needs reorder only</span>
            </Switch.Content>
          </Switch>
          <div className="ml-auto text-sm text-muted">
            Est. PO Total: <span className="font-bold text-foreground nums">{formatMoney(totalOrderValue)}</span>
          </div>
        </div>
      </Card>

      <div className="overflow-x-auto">
        <Table>
          <Table.ScrollContainer>
            <Table.Content aria-label="Replenishment plan" className="min-w-[1000px]">
              <Table.Header>
                <Table.Column isRowHeader>ITEM / SUPPLIER</Table.Column>
                <Table.Column>STOCK / OPEN PO</Table.Column>
                <Table.Column>7D / 30D / 90D</Table.Column>
                <Table.Column>DAILY AVG</Table.Column>
                <Table.Column>COVER / ROP</Table.Column>
                <Table.Column>MOQ / PACK</Table.Column>
                <Table.Column>ORDER QTY</Table.Column>
                <Table.Column>EST. COST</Table.Column>
              </Table.Header>
              <Table.Body renderEmptyState={() => <EmptyPanel title="No items to order yet — the item master is still syncing." />}>
                {paging.paged.map((r) => (
                  <Table.Row key={r.item.id} id={r.item.id}>
                    <Table.Cell>
                      <span className="block font-semibold text-foreground">{r.item.name}</span>
                      <span className="mt-0.5 block text-[11px] text-muted">{r.item.supplierName ?? "Unassigned supplier"}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className={`nums ${r.stock < 0 ? "font-semibold text-danger" : ""}`}>{r.stock} on hand</span>
                      <span className="mt-0.5 block text-[11px] text-muted nums">Open PO: {r.openPoQty}</span>
                    </Table.Cell>
                    <Table.Cell className="mono nums text-xs">
                      {r.item.sales7d ?? "—"} / {r.item.sales30d ?? "—"} / {r.item.sales90d ?? "—"}
                    </Table.Cell>
                    <Table.Cell>
                      <CellNumberInput
                        aria-label={`Daily sales for ${r.item.name}`}
                        step={0.5}
                        value={r.item.dailySales ?? null}
                        onValueChange={(v) => onUpdateItem(r.item.id, { dailySales: v }, "Updated daily sales")}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <span className="nums">{r.daysOfCover === null ? "—" : `${r.daysOfCover.toFixed(1)}d`}</span>
                      <span className="mt-0.5 block text-[11px] text-muted nums">ROP: {r.reorderPoint.toFixed(0)}</span>
                    </Table.Cell>
                    <Table.Cell className="nums text-xs">MOQ {r.moq} · Pack {r.packSize}</Table.Cell>
                    <Table.Cell>
                      <CellNumberInput
                        aria-label={`Order quantity for ${r.item.name}`}
                        min={0}
                        value={r.finalQty}
                        onValueChange={(v) => setQtyOverrides((prev) => ({ ...prev, [r.item.id]: Math.max(0, v ?? 0) }))}
                      />
                    </Table.Cell>
                    <Table.Cell className="nums font-semibold">{formatMoney(r.lineCost)}</Table.Cell>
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
