"use client";

import { useMemo, useState } from "react";
import { Button, Card, Label, ListBox, NumberField, Select, TextField, Input } from "@heroui/react";
import { CheckCircle2, Download, Plus, Trash2 } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { calcMarginPct, formatMoney } from "@/lib/retail-math";
import { Item, PromoType } from "@/lib/types";
import { EmptyPanel, MetricCard, PanelCard } from "@/components/ui";
import { Table } from "@heroui/react";

const PROMO_TYPES: { value: PromoType; label: string }[] = [
  { value: "percent", label: "% Off" },
  { value: "fixed", label: "Fixed AED Off" },
  { value: "buy_x_get_y", label: "Buy X Get Y (Free-item allocation)" },
  { value: "bundle", label: "Bundle Discount (%)" },
];

type Props = {
  items: Item[];
  onSubmitPromoApproval: (campaignName: string, itemCount: number, itemIds: string[]) => void;
};

export function PromotionHubView({ items, onSubmitPromoApproval }: Props) {
  const [campaignName, setCampaignName] = useState("Weekend Fresh & Pantry Promo");
  const [promoType, setPromoType] = useState<PromoType>("percent");
  const [discountValue, setDiscountValue] = useState(15);
  const [buyQty, setBuyQty] = useState(2);
  const [getQty, setGetQty] = useState(1);
  const [expectedLiftPct, setExpectedLiftPct] = useState(40);
  const [durationDays, setDurationDays] = useState(7);
  const [selectedIdToAdd, setSelectedIdToAdd] = useState("");
  const [promoItemIds, setPromoItemIds] = useState<string[]>([]);

  const pricedItems = useMemo(() => items.filter((i) => i.price !== null && i.price > 0), [items]);

  const promoRows = useMemo(() => {
    const disc = Math.max(0, discountValue || 0);
    const bx = Math.max(1, Math.round(buyQty || 1));
    const gy = Math.max(1, Math.round(getQty || 1));
    const lift = Math.max(0, expectedLiftPct || 0);
    const days = Math.max(1, durationDays || 1);

    return promoItemIds
      .map((id) => items.find((i) => i.id === id))
      .filter((i): i is Item => Boolean(i))
      .map((item) => {
        const basePrice = item.price ?? 0;
        const unitCost = item.cost ?? 0;
        let effectiveUnitPrice = basePrice;

        if (promoType === "percent") effectiveUnitPrice = Math.max(0, basePrice * (1 - disc / 100));
        else if (promoType === "fixed") effectiveUnitPrice = Math.max(0, basePrice - disc);
        else if (promoType === "buy_x_get_y") effectiveUnitPrice = (basePrice * bx) / (bx + gy);
        else if (promoType === "bundle") effectiveUnitPrice = Math.max(0, basePrice * (1 - disc / 100));

        const promoGpPct = calcMarginPct(item.cost, effectiveUnitPrice);
        const baseDaily = item.dailySales ?? 2;
        const baselineUnits = Math.round(baseDaily * days);
        const projectedUnits = Math.round(baseDaily * (1 + lift / 100) * days);
        const baselineProfit = item.cost !== null ? (basePrice - unitCost) * baselineUnits : null;
        const projectedRevenue = effectiveUnitPrice * projectedUnits;
        const projectedCogs = unitCost * projectedUnits;
        const projectedProfit = item.cost !== null ? projectedRevenue - projectedCogs : null;
        const incrementalGp =
          projectedProfit !== null && baselineProfit !== null ? projectedProfit - baselineProfit : null;
        const stockShortfall = item.stock !== null ? projectedUnits - item.stock : null;
        const belowCost = item.cost !== null && effectiveUnitPrice < item.cost;

        return { item, effectiveUnitPrice, promoGpPct, projectedUnits, projectedRevenue, projectedCogs, projectedProfit, incrementalGp, stockShortfall, belowCost };
      });
  }, [items, promoItemIds, promoType, discountValue, buyQty, getQty, expectedLiftPct, durationDays]);

  const totals = useMemo(() => {
    return {
      revenue: promoRows.reduce((s, r) => s + r.projectedRevenue, 0),
      profit: promoRows.reduce((s, r) => s + (r.projectedProfit ?? 0), 0),
      incrementalGp: promoRows.reduce((s, r) => s + (r.incrementalGp ?? 0), 0),
      belowCostCount: promoRows.filter((r) => r.belowCost).length,
    };
  }, [promoRows]);

  function addItemToPromo() {
    const targetId = selectedIdToAdd || pricedItems[0]?.id;
    if (!targetId || promoItemIds.includes(targetId)) return;
    setPromoItemIds((prev) => [...prev, targetId]);
    setSelectedIdToAdd("");
  }

  function exportPromoCsv() {
    downloadCsv(
      "stox-promotion-plan.csv",
      ["Campaign", "Type", "Barcode", "Item Name", "Regular Price", "Effective Promo Price", "Cost", "Promo GP %", "Projected Units", "Promo Revenue", "Promo COGS", "Promo GP", "Incremental GP"],
      promoRows.map((r) => [
        campaignName, promoType, r.item.barcode, r.item.name, r.item.price, r.effectiveUnitPrice.toFixed(2), r.item.cost,
        r.promoGpPct !== null ? r.promoGpPct.toFixed(2) : "", r.projectedUnits, r.projectedRevenue.toFixed(2), r.projectedCogs.toFixed(2),
        r.projectedProfit !== null ? r.projectedProfit.toFixed(2) : "", r.incrementalGp !== null ? r.incrementalGp.toFixed(2) : "",
      ])
    );
  }

  return (
    <PanelCard
      title="AI Promotion Hub — Incremental GP & Bundle Simulator"
      description="Evaluates promotions on Incremental Gross Profit (Promotional Net Revenue − Promotional COGS), including Buy X Get Y free-item cost allocation."
      actions={
        <>
          <Button size="sm" isDisabled={promoRows.length === 0} onPress={() => onSubmitPromoApproval(campaignName, promoRows.length, promoRows.map((r) => r.item.id))}>
            <CheckCircle2 className="size-4" aria-hidden /> Submit for Approval
          </Button>
          <Button variant="secondary" size="sm" onPress={exportPromoCsv} isDisabled={promoRows.length === 0}>
            <Download className="size-4" aria-hidden /> Export CSV
          </Button>
        </>
      }
    >
      <Card variant="secondary" className="mb-4 p-4">
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <TextField aria-label="Campaign name" className="w-56" value={campaignName} onChange={setCampaignName}>
            <Label>Campaign</Label>
            <Input placeholder="Campaign name" />
          </TextField>
          <div className="w-56">
            <Select aria-label="Promo type" value={promoType} onChange={(k) => setPromoType((k as PromoType) ?? "percent")}>
              <Label>Promo Type</Label>
              <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {PROMO_TYPES.map((t) => (
                    <ListBox.Item key={t.value} id={t.value} textValue={t.label}>{t.label}<ListBox.ItemIndicator /></ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>
          {promoType === "buy_x_get_y" ? (
            <>
              <NumberField aria-label="Buy X" className="w-24" minValue={1} value={buyQty} onChange={(v) => setBuyQty(v ?? 1)}>
                <Label>Buy X</Label><NumberField.Group><NumberField.Input /></NumberField.Group>
              </NumberField>
              <NumberField aria-label="Get Y free" className="w-24" minValue={1} value={getQty} onChange={(v) => setGetQty(v ?? 1)}>
                <Label>Get Y Free</Label><NumberField.Group><NumberField.Input /></NumberField.Group>
              </NumberField>
            </>
          ) : (
            <NumberField aria-label="Discount" className="w-28" minValue={0} value={discountValue} onChange={(v) => setDiscountValue(v ?? 0)}>
              <Label>Discount</Label><NumberField.Group><NumberField.Input /></NumberField.Group>
            </NumberField>
          )}
          <NumberField aria-label="Lift percent" className="w-24" minValue={0} value={expectedLiftPct} onChange={(v) => setExpectedLiftPct(v ?? 0)}>
            <Label>Lift (%)</Label><NumberField.Group><NumberField.Input /></NumberField.Group>
          </NumberField>
          <NumberField aria-label="Duration days" className="w-24" minValue={1} value={durationDays} onChange={(v) => setDurationDays(v ?? 1)}>
            <Label>Days</Label><NumberField.Group><NumberField.Input /></NumberField.Group>
          </NumberField>
        </div>
      </Card>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Promo Net Revenue" value={formatMoney(totals.revenue)} />
        <MetricCard label="Promotional GP" value={formatMoney(totals.profit)} tone={totals.profit < 0 ? "danger" : "success"} />
        <MetricCard label="Incremental GP vs Baseline" value={`${totals.incrementalGp >= 0 ? "+" : ""}${formatMoney(totals.incrementalGp)}`} tone={totals.incrementalGp < 0 ? "danger" : "success"} />
        <MetricCard label="Below-Cost Alerts" value={totals.belowCostCount} tone={totals.belowCostCount > 0 ? "danger" : "default"} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-96 max-w-full">
          <Select aria-label="Add product to campaign" value={selectedIdToAdd || null} onChange={(k) => setSelectedIdToAdd(k == null ? "" : String(k))} placeholder="Select a product to add…">
            <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
            <Select.Popover>
              <ListBox>
                {pricedItems.filter((i) => !promoItemIds.includes(i.id)).map((i) => (
                  <ListBox.Item key={i.id} id={i.id} textValue={i.name}>{i.name} ({formatMoney(i.price)})<ListBox.ItemIndicator /></ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        </div>
        <Button size="sm" onPress={addItemToPromo} isDisabled={pricedItems.length === 0}>
          <Plus className="size-4" aria-hidden /> Add to campaign
        </Button>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <Table.ScrollContainer>
            <Table.Content aria-label="Promotion plan" className="min-w-[1000px]">
              <Table.Header>
                <Table.Column isRowHeader>ITEM</Table.Column>
                <Table.Column>REG. PRICE</Table.Column>
                <Table.Column>EFF. PROMO PRICE</Table.Column>
                <Table.Column>PROMO GP %</Table.Column>
                <Table.Column>PROJ. UNITS</Table.Column>
                <Table.Column>STOCK CHECK</Table.Column>
                <Table.Column>INCREMENTAL GP</Table.Column>
                <Table.Column>ACTIONS</Table.Column>
              </Table.Header>
              <Table.Body renderEmptyState={() => <EmptyPanel title="Add products above to simulate campaign profitability." />}>
                {promoRows.map((r) => (
                  <Table.Row key={r.item.id} id={r.item.id}>
                    <Table.Cell>
                      <span className="block font-semibold">{r.item.name}</span>
                      <span className="mono text-[11px] text-muted">{r.item.barcode}</span>
                    </Table.Cell>
                    <Table.Cell className="nums">{formatMoney(r.item.price)}</Table.Cell>
                    <Table.Cell className="nums font-semibold">{formatMoney(r.effectiveUnitPrice)}</Table.Cell>
                    <Table.Cell className={`nums ${r.belowCost ? "text-danger" : ""}`}>
                      {r.promoGpPct === null ? "—" : `${r.promoGpPct.toFixed(1)}%`}
                      {r.belowCost && <span className="mt-0.5 block text-[11px] font-semibold text-danger">Below cost!</span>}
                    </Table.Cell>
                    <Table.Cell className="nums">{r.projectedUnits}</Table.Cell>
                    <Table.Cell className={`nums ${r.stockShortfall !== null && r.stockShortfall > 0 ? "text-danger" : ""}`}>
                      {r.item.stock ?? "—"} on hand
                      {r.stockShortfall !== null && r.stockShortfall > 0 && (
                        <span className="mt-0.5 block text-[11px] text-danger">Short by {r.stockShortfall}</span>
                      )}
                    </Table.Cell>
                    <Table.Cell className={`nums ${r.incrementalGp !== null && r.incrementalGp < 0 ? "text-danger" : ""}`}>
                      {r.incrementalGp !== null ? `${r.incrementalGp >= 0 ? "+" : ""}${formatMoney(r.incrementalGp)}` : "—"}
                    </Table.Cell>
                    <Table.Cell>
                      <Button isIconOnly variant="danger-soft" size="sm" aria-label="Remove from campaign" onPress={() => setPromoItemIds((prev) => prev.filter((id) => id !== r.item.id))}>
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
        </Table>
      </div>
    </PanelCard>
  );
}
