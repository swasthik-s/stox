"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Checkbox,
  Chip,
  Label,
  ListBox,
  NumberField,
  SearchField,
  Select,
  Switch,
  Table,
} from "@heroui/react";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Download, RotateCcw, Trash2 } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import {
  calcCompetitorStats,
  calcMarginPct,
  calcProposedPrice,
  formatMoney,
  PriceGuardrail,
  STRATEGY_LABEL,
} from "@/lib/retail-math";
import {
  DEFAULT_MAX_CHANGE_PCT,
  DEFAULT_STRATEGY,
  DEFAULT_UNDERCUT_PCT,
  resolveRule,
  ruleCoverage,
  syncRulesWithCategories,
} from "@/lib/pricing-rules";
import { DEFAULT_CATEGORY_RULES } from "@/lib/sample-data";
import { STORAGE_KEYS, usePersistedState } from "@/lib/use-persisted-state";
import { CategoryPricingRule, Item, PricingStrategy, RoundingRule } from "@/lib/types";
import { CellNumberInput, EmptyPanel, MetricCard, PanelCard, TablePagination, usePagination } from "@/components/ui";

const PAGE_SIZE = 25;

const ROUNDING_OPTIONS: { value: RoundingRule; label: string }[] = [
  { value: "none", label: "Exact (.00)" },
  { value: "0.25", label: "Nearest .25" },
  { value: "0.50", label: "Nearest .50" },
  { value: "0.95", label: "End in .95" },
  { value: "0.99", label: "End in .99" },
];

const STRATEGIES: { value: PricingStrategy; label: string }[] = [
  { value: "margin", label: "Target margin" },
  { value: "match_min", label: "Match lowest competitor" },
  { value: "undercut", label: "Undercut competitor" },
  { value: "premium", label: "Premium over competitor" },
  { value: "hold", label: "Hold shelf price" },
];

type Props = {
  items: Item[];
  onSubmitPriceApproval: (updates: { id: string; newPrice: number }[], reason: string) => void;
};

export function RepricerView({ items, onSubmitPriceApproval }: Props) {
  const [useCategoryRules, setUseCategoryRules] = useState(true);
  const [globalTarget, setGlobalTarget] = useState("22");
  const [globalMin, setGlobalMin] = useState("10");
  const [globalStrategy, setGlobalStrategy] = useState<PricingStrategy>("margin");
  const [rounding, setRounding] = useState<RoundingRule>("0.95");
  const [changeGuardrail, setChangeGuardrail] = useState(DEFAULT_MAX_CHANGE_PCT);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [kviOnly, setKviOnly] = useState(false);
  const [competitorOnly, setCompetitorOnly] = useState(false);
  const [ruleQuery, setRuleQuery] = useState("");
  const [rules, setRules] = usePersistedState<CategoryPricingRule[]>(
    STORAGE_KEYS.pricingRules,
    DEFAULT_CATEGORY_RULES
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.category.trim()) set.add(i.category.trim());
    });
    return Array.from(set).sort();
  }, [items]);

  // Every catalogue category gets a rule the first time it is seen.
  const coveredRules = useMemo(
    () => syncRulesWithCategories(rules, categories),
    [rules, categories]
  );

  const coverage = useMemo(() => ruleCoverage(coveredRules, categories), [coveredRules, categories]);

  const categoryStats = useMemo(() => {
    const stats = new Map<
      string,
      { count: number; belowFloor: number; gps: number[]; withCompetitor: number; rule: CategoryPricingRule }
    >();
    for (const category of categories) {
      stats.set(category, {
        count: 0,
        belowFloor: 0,
        gps: [],
        withCompetitor: 0,
        rule: resolveRule(coveredRules, category),
      });
    }
    for (const item of items) {
      const key = item.category.trim();
      const entry = stats.get(key);
      if (!entry) continue;
      entry.count += 1;
      const gp = calcMarginPct(item.cost, item.price);
      if (gp !== null) {
        entry.gps.push(gp);
        if (gp < entry.rule.minGpPct) entry.belowFloor += 1;
      }
      if (Object.keys(item.competitorPrices ?? {}).length > 0) entry.withCompetitor += 1;
    }
    return stats;
  }, [items, categories, coveredRules]);

  const rows = useMemo(() => {
    return items
      .filter((item) => {
        if (item.cost === null || item.cost <= 0) return false;
        if (categoryFilter !== "ALL" && item.category.trim() !== categoryFilter) return false;
        if (kviOnly && !item.isKvi) return false;
        if (competitorOnly && Object.keys(item.competitorPrices ?? {}).length === 0) return false;
        return true;
      })
      .map((item) => {
        const rule = useCategoryRules
          ? resolveRule(coveredRules, item.category.trim())
          : {
              category: item.category,
              targetGpPct: Number(globalTarget) || 20,
              minGpPct: Number(globalMin) || 10,
              maxGpPct: 65,
              strategy: globalStrategy,
              undercutPct: DEFAULT_UNDERCUT_PCT,
              maxChangePct: changeGuardrail,
            };
        const comp = calcCompetitorStats(item);
        const rec = calcProposedPrice({
          cost: item.cost,
          targetMarginPct: rule.targetGpPct,
          minMarginPct: rule.minGpPct,
          maxMarginPct: rule.maxGpPct,
          rounding,
          competitorMin: comp.min,
          isKvi: item.isKvi,
          strategy: rule.strategy,
          undercutPct: rule.undercutPct,
          currentPrice: item.price,
          maxChangePct: useCategoryRules ? (rule.maxChangePct ?? changeGuardrail) : changeGuardrail,
        });
        const currentGp = calcMarginPct(item.cost, item.price);
        const daily = item.dailySales ?? 0;
        const delta = rec.price !== null && item.price !== null ? rec.price - item.price : null;

        const position: "Cheapest" | "At market" | "Above market" | "—" =
          comp.min === null || item.price === null
            ? "—"
            : item.price <= comp.min * 0.999
              ? "Cheapest"
              : comp.avg !== null && item.price <= comp.avg * 1.02
                ? "At market"
                : "Above market";

        return {
          item,
          rule,
          comp,
          currentGp,
          proposed: rec.price,
          proposedGp: rec.gpPct,
          guardrail: rec.guardrail as PriceGuardrail,
          explanation: rec.explanation,
          strategy: rec.strategy,
          belowFloor: currentGp !== null && currentGp < rule.minGpPct,
          delta,
          position,
          monthlyDelta: delta !== null && daily > 0 ? delta * daily * 30 : null,
        };
      });
  }, [
    items,
    categoryFilter,
    kviOnly,
    competitorOnly,
    useCategoryRules,
    coveredRules,
    globalTarget,
    globalMin,
    globalStrategy,
    rounding,
    changeGuardrail,
  ]);

  const paging = usePagination(rows, PAGE_SIZE);

  const summary = useMemo(() => {
    const gpsNow: number[] = [];
    const gpsAfter: number[] = [];
    let belowFloor = 0;
    let monthlyGpDelta = 0;
    let withCompetitor = 0;
    let cheapest = 0;
    let moves = 0;
    for (const row of rows) {
      if (row.currentGp !== null) gpsNow.push(row.currentGp);
      if (row.proposedGp !== null) gpsAfter.push(row.proposedGp);
      if (row.belowFloor) belowFloor += 1;
      if (row.monthlyDelta !== null) monthlyGpDelta += row.monthlyDelta;
      if (row.comp.min !== null) withCompetitor += 1;
      if (row.position === "Cheapest") cheapest += 1;
      if (row.delta !== null && row.delta !== 0) moves += 1;
    }
    const avg = (values: number[]) =>
      values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
    return {
      avgNow: avg(gpsNow),
      avgAfter: avg(gpsAfter),
      belowFloor,
      monthlyGpDelta,
      withCompetitor,
      cheapest,
      moves,
    };
  }, [rows]);

  function submitIds(ids: Set<string>) {
    const updates = rows
      .filter((row) => ids.has(row.item.id) && row.proposed !== null)
      .map((row) => ({ id: row.item.id, newPrice: row.proposed as number }));
    if (updates.length === 0) return;
    onSubmitPriceApproval(
      updates,
      `Repricer batch of ${updates.length} · ${useCategoryRules ? "category rules" : `${globalTarget}% GP`} · rounding ${rounding} · guardrail ${useCategoryRules ? "per category" : `${changeGuardrail}%`}`
    );
    setSelectedIds(new Set());
  }

  function updateRule(category: string, patch: Partial<CategoryPricingRule>) {
    // Edit the stored copy when it exists, otherwise seed it from the resolved rule.
    setRules((prev) => {
      const exists = prev.some((rule) => rule.category === category);
      if (!exists) {
        return [...prev, { ...resolveRule(prev, category), ...patch }];
      }
      return prev.map((rule) => (rule.category === category ? { ...rule, ...patch } : rule));
    });
  }

  function exportPriceSheet() {
    downloadCsv(
      "stox-repricer-export.csv",
      [
        "Item Number",
        "Barcode",
        "Item Name",
        "Category",
        "KVI",
        "Strategy",
        "Cost",
        "WAC",
        "Current Price",
        "Current GP %",
        "Lowest Competitor",
        "Competitor Avg",
        "Price Index",
        "Position",
        "Recommended Price",
        "Expected GP %",
        "Delta",
        "Monthly GP Impact",
        "Guardrail",
        "Explanation",
      ],
      rows.map((row) => [
        row.item.itemNumber ?? "",
        row.item.barcode,
        row.item.name,
        row.item.category,
        row.item.isKvi ? "Yes" : "No",
        STRATEGY_LABEL[row.strategy],
        row.item.cost,
        row.item.wac ?? "",
        row.item.price,
        row.currentGp !== null ? row.currentGp.toFixed(2) : "",
        row.comp.min !== null ? `${row.comp.minCompetitor} (${row.comp.min.toFixed(2)})` : "",
        row.comp.avg !== null ? row.comp.avg.toFixed(2) : "",
        row.comp.priceIndex !== null ? row.comp.priceIndex.toFixed(1) : "",
        row.position,
        row.proposed,
        row.proposedGp !== null ? row.proposedGp.toFixed(2) : "",
        row.delta !== null ? row.delta.toFixed(2) : "",
        row.monthlyDelta !== null ? row.monthlyDelta.toFixed(2) : "",
        row.guardrail,
        row.explanation,
      ])
    );
  }

  const visibleRules = coveredRules
    .filter((rule) => rule.category.toLowerCase().includes(ruleQuery.trim().toLowerCase()))
    .sort((a, b) => a.category.localeCompare(b.category));

  return (
    <PanelCard
      title="AI Repricer — every category, every guardrail"
      description="Per-category GP targets and competitive strategies for the whole catalogue, driven by competitor prices, KVI flags and change limits. Every price change still routes to Approvals."
      actions={
        <>
          <Button size="sm" onPress={() => submitIds(selectedIds)} isDisabled={selectedIds.size === 0}>
            <CheckCircle2 className="size-4" aria-hidden /> Submit {selectedIds.size || ""} for approval
          </Button>
          <Button variant="secondary" size="sm" onPress={exportPriceSheet} isDisabled={rows.length === 0}>
            <Download className="size-4" aria-hidden /> Export price sheet
          </Button>
        </>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <MetricCard
          label="Priced SKUs"
          value={rows.length.toLocaleString()}
          sub={`${summary.moves} price moves proposed`}
          tone="accent"
        />
        <MetricCard
          label="Average GP"
          value={summary.avgNow !== null ? `${summary.avgNow.toFixed(1)}%` : "—"}
          sub={summary.avgAfter !== null ? `→ ${summary.avgAfter.toFixed(1)}% after repricing` : "—"}
          tone={
            summary.avgNow !== null && summary.avgAfter !== null && summary.avgAfter > summary.avgNow
              ? "success"
              : "default"
          }
        />
        <MetricCard
          label="Below category floor"
          value={summary.belowFloor.toLocaleString()}
          sub={`${coverage.covered}/${coverage.total} categories have a rule`}
          tone={summary.belowFloor > 0 ? "warning" : "success"}
        />
        <MetricCard
          label="Monthly GP impact"
          value={`${summary.monthlyGpDelta >= 0 ? "+" : "−"}${formatMoney(Math.abs(summary.monthlyGpDelta))}`}
          sub="Projected at current daily velocity"
          tone={summary.monthlyGpDelta >= 0 ? "success" : "danger"}
        />
        <MetricCard
          label="Competitor coverage"
          value={`${summary.withCompetitor}/${rows.length}`}
          sub={`${summary.cheapest} items cheapest in market`}
        />
      </div>

      <Card variant="secondary" className="mb-4 p-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <Switch isSelected={useCategoryRules} onChange={setUseCategoryRules}>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <span className="text-sm font-medium">Use category rules</span>
            </Switch.Content>
          </Switch>

          {!useCategoryRules && (
            <>
              <NumberField
                aria-label="Global target GP percent"
                className="w-36"
                minValue={0}
                maxValue={99}
                value={Number(globalTarget)}
                onChange={(v) => setGlobalTarget(String(v ?? 0))}
              >
                <Label>Global target GP (%)</Label>
                <NumberField.Group>
                  <NumberField.Input />
                </NumberField.Group>
              </NumberField>
              <NumberField
                aria-label="Min GP floor percent"
                className="w-36"
                minValue={0}
                maxValue={99}
                value={Number(globalMin)}
                onChange={(v) => setGlobalMin(String(v ?? 0))}
              >
                <Label>Global floor (%)</Label>
                <NumberField.Group>
                  <NumberField.Input />
                </NumberField.Group>
              </NumberField>
              <div className="w-52">
                <Select
                  aria-label="Global strategy"
                  value={globalStrategy}
                  onChange={(key) => setGlobalStrategy((key as PricingStrategy) ?? DEFAULT_STRATEGY)}
                >
                  <Label>Global strategy</Label>
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      {STRATEGIES.map((option) => (
                        <ListBox.Item key={option.value} id={option.value} textValue={option.label}>
                          {option.label}
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>
              </div>
            </>
          )}

          <div className="w-40">
            <Select aria-label="Rounding rule" value={rounding} onChange={(k) => setRounding((k as RoundingRule) ?? "0.95")}>
              <Label>Rounding</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {ROUNDING_OPTIONS.map((option) => (
                    <ListBox.Item key={option.value} id={option.value} textValue={option.label}>
                      {option.label}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>

          <NumberField
            aria-label="Change guardrail percent"
            className="w-40"
            minValue={0}
            maxValue={100}
            value={changeGuardrail}
            onChange={(v) => setChangeGuardrail(v ?? 0)}
          >
            <Label>Max move vs shelf (%)</Label>
            <NumberField.Group>
              <NumberField.Input />
            </NumberField.Group>
          </NumberField>

          <div className="w-52">
            <Select
              aria-label="Category filter"
              value={categoryFilter}
              onChange={(k) => setCategoryFilter(k == null ? "ALL" : String(k))}
            >
              <Label>Category view</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  <ListBox.Item id="ALL" textValue="All categories">
                    All categories ({items.length})
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                  {categories.map((category) => (
                    <ListBox.Item key={category} id={category} textValue={category}>
                      {category} ({categoryStats.get(category)?.count ?? 0})
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>

          <Switch isSelected={kviOnly} onChange={setKviOnly}>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <span className="text-sm font-medium">KVI only</span>
            </Switch.Content>
          </Switch>

          <Switch isSelected={competitorOnly} onChange={setCompetitorOnly}>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <span className="text-sm font-medium">Competitor data only</span>
            </Switch.Content>
          </Switch>
        </div>
      </Card>

      <Card variant="secondary" className="mb-4 p-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">Category rules — all {coverage.total} categories</p>
            <p className="text-xs text-muted">
              New departments are seeded automatically from their retail family. Edit any target, floor, strategy or
              guardrail here; every change reprices the whole catalogue live.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <SearchField
              aria-label="Search categories"
              value={ruleQuery}
              onChange={setRuleQuery}
              className="w-52"
            >
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input placeholder="Filter categories" />
                <SearchField.ClearButton />
              </SearchField.Group>
            </SearchField>
            <Button
              variant="secondary"
              size="sm"
              onPress={() => {
                setRules(DEFAULT_CATEGORY_RULES);
                setSelectedIds(new Set());
              }}
            >
              <RotateCcw className="size-4" aria-hidden /> Reset rules
            </Button>
          </div>
        </div>

        <div className="max-h-[320px] overflow-y-auto rounded-lg border border-separator">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Category pricing rules" className="min-w-[1000px]">
                <Table.Header>
                  <Table.Column isRowHeader>CATEGORY</Table.Column>
                  <Table.Column>SKU</Table.Column>
                  <Table.Column>AVG GP</Table.Column>
                  <Table.Column>TARGET %</Table.Column>
                  <Table.Column>FLOOR %</Table.Column>
                  <Table.Column>CEILING %</Table.Column>
                  <Table.Column>STRATEGY</Table.Column>
                  <Table.Column>OFFSET %</Table.Column>
                  <Table.Column>MAX MOVE %</Table.Column>
                  <Table.Column> </Table.Column>
                </Table.Header>
                <Table.Body
                  renderEmptyState={() => (
                    <EmptyPanel
                      title="No categories yet"
                      description="Import an item master CSV or load the demo dataset and every category appears here."
                    />
                  )}
                >
                  {visibleRules.map((rule) => {
                    const stats = categoryStats.get(rule.category);
                    const avgGp =
                      stats && stats.gps.length > 0
                        ? stats.gps.reduce((a, b) => a + b, 0) / stats.gps.length
                        : null;
                    return (
                      <Table.Row key={rule.category} id={rule.category}>
                        <Table.Cell>
                          <span className="text-[13px] font-semibold text-foreground">{rule.category}</span>
                          <span className="mt-0.5 block text-[10px] text-muted">
                            {stats?.withCompetitor ?? 0} with competitor prices
                          </span>
                        </Table.Cell>
                        <Table.Cell>
                          <span className="nums text-[13px]">{stats?.count ?? 0}</span>
                          {(stats?.belowFloor ?? 0) > 0 && (
                            <span className="mt-0.5 block text-[10px] text-warning">
                              {stats?.belowFloor} below floor
                            </span>
                          )}
                        </Table.Cell>
                        <Table.Cell>
                          <span className={`nums text-[13px] ${avgGp !== null && avgGp < rule.minGpPct ? "text-danger" : ""}`}>
                            {avgGp !== null ? `${avgGp.toFixed(1)}%` : "—"}
                          </span>
                        </Table.Cell>
                        <Table.Cell>
                          <CellNumberInput
                            aria-label={`${rule.category} target GP`}
                            className="w-16"
                            value={rule.targetGpPct}
                            onValueChange={(v) => updateRule(rule.category, { targetGpPct: v ?? 0 })}
                          />
                        </Table.Cell>
                        <Table.Cell>
                          <CellNumberInput
                            aria-label={`${rule.category} floor GP`}
                            className="w-16"
                            value={rule.minGpPct}
                            onValueChange={(v) => updateRule(rule.category, { minGpPct: v ?? 0 })}
                          />
                        </Table.Cell>
                        <Table.Cell>
                          <CellNumberInput
                            aria-label={`${rule.category} ceiling GP`}
                            className="w-16"
                            value={rule.maxGpPct}
                            onValueChange={(v) => updateRule(rule.category, { maxGpPct: v ?? 0 })}
                          />
                        </Table.Cell>
                        <Table.Cell>
                          <Select
                            aria-label={`${rule.category} strategy`}
                            value={rule.strategy ?? DEFAULT_STRATEGY}
                            onChange={(key) =>
                              updateRule(rule.category, {
                                strategy: (key as PricingStrategy) ?? DEFAULT_STRATEGY,
                              })
                            }
                          >
                            <Select.Trigger className="h-8 w-44 text-xs">
                              <Select.Value />
                              <Select.Indicator />
                            </Select.Trigger>
                            <Select.Popover>
                              <ListBox>
                                {STRATEGIES.map((option) => (
                                  <ListBox.Item key={option.value} id={option.value} textValue={option.label}>
                                    {option.label}
                                    <ListBox.ItemIndicator />
                                  </ListBox.Item>
                                ))}
                              </ListBox>
                            </Select.Popover>
                          </Select>
                        </Table.Cell>
                        <Table.Cell>
                          <CellNumberInput
                            aria-label={`${rule.category} competitor position percent`}
                            className="w-16"
                            value={rule.undercutPct ?? DEFAULT_UNDERCUT_PCT}
                            onValueChange={(v) => updateRule(rule.category, { undercutPct: v ?? 0 })}
                          />
                        </Table.Cell>
                        <Table.Cell>
                          <CellNumberInput
                            aria-label={`${rule.category} max change percent`}
                            className="w-16"
                            value={rule.maxChangePct ?? DEFAULT_MAX_CHANGE_PCT}
                            onValueChange={(v) => updateRule(rule.category, { maxChangePct: v ?? 0 })}
                          />
                        </Table.Cell>
                        <Table.Cell>
                          <Button
                            isIconOnly
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${rule.category} rule`}
                            onPress={() => setRules((prev) => prev.filter((x) => x.category !== rule.category))}
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </Button>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        </div>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onPress={() =>
            setSelectedIds(
              new Set(rows.filter((row) => row.belowFloor).map((row) => row.item.id))
            )
          }
          isDisabled={rows.length === 0}
        >
          Select below floor ({summary.belowFloor})
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onPress={() =>
            setSelectedIds(
              new Set(
                rows
                  .filter((row) => row.delta !== null && row.delta < 0)
                  .map((row) => row.item.id)
              )
            )
          }
          isDisabled={rows.length === 0}
        >
          <ArrowDownRight className="size-3.5" aria-hidden /> Decreases
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onPress={() =>
            setSelectedIds(
              new Set(
                rows
                  .filter((row) => row.delta !== null && row.delta > 0)
                  .map((row) => row.item.id)
              )
            )
          }
          isDisabled={rows.length === 0}
        >
          <ArrowUpRight className="size-3.5" aria-hidden /> Increases
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => setSelectedIds(new Set(rows.map((row) => row.item.id)))}
          isDisabled={rows.length === 0}
        >
          Select all {rows.length}
        </Button>
        <span className="ms-auto text-xs text-muted nums">
          {selectedIds.size} selected · guardrails limit how far a price can move in one batch
        </span>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <Table.ScrollContainer>
            <Table.Content
              aria-label="Repricer recommendations"
              className="min-w-[1180px]"
              selectionMode="multiple"
              selectedKeys={selectedIds}
              onSelectionChange={(keys) => {
                if (keys === "all") {
                  setSelectedIds(new Set(rows.map((row) => row.item.id)));
                } else {
                  setSelectedIds(new Set(Array.from(keys).map(String)));
                }
              }}
            >
              <Table.Header>
                <Table.Column className="pe-0">
                  <Checkbox slot="selection" aria-label="Select all">
                    <Checkbox.Content>
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                    </Checkbox.Content>
                  </Checkbox>
                </Table.Column>
                <Table.Column isRowHeader>ITEM</Table.Column>
                <Table.Column>CATEGORY / RULE</Table.Column>
                <Table.Column>COST / WAC</Table.Column>
                <Table.Column>CURRENT</Table.Column>
                <Table.Column>MARKET</Table.Column>
                <Table.Column>RECOMMENDED</Table.Column>
                <Table.Column>IMPACT</Table.Column>
                <Table.Column>WHY</Table.Column>
              </Table.Header>
              <Table.Body
                renderEmptyState={() => (
                  <EmptyPanel
                    title="Nothing to reprice"
                    description="Items need a valid cost. Import data or load the sample dataset to run the Repricer."
                  />
                )}
              >
                {paging.paged.map((row) => (
                  <Table.Row key={row.item.id} id={row.item.id}>
                    <Table.Cell className="pe-0">
                      <Checkbox slot="selection" aria-label={`Select ${row.item.name}`}>
                        <Checkbox.Content>
                          <Checkbox.Control>
                            <Checkbox.Indicator />
                          </Checkbox.Control>
                        </Checkbox.Content>
                      </Checkbox>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                        {row.item.name}
                        {row.item.isKvi && (
                          <Chip size="sm" variant="soft" color="accent">
                            KVI
                          </Chip>
                        )}
                      </span>
                      <span className="mono mt-0.5 block text-[10px] text-muted">{row.item.barcode}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="block text-[12px] text-foreground">
                        {row.item.category || "Uncategorised"}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-muted">
                        {STRATEGY_LABEL[row.strategy]} · {row.rule.minGpPct}–{row.rule.maxGpPct}% GP
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      <span className="nums text-[13px]">{formatMoney(row.item.cost)}</span>
                      <span className="nums mt-0.5 block text-[10px] text-muted">WAC {formatMoney(row.item.wac)}</span>
                    </Table.Cell>
                    <Table.Cell className={row.belowFloor ? "text-danger" : undefined}>
                      <span className="nums text-[13px] font-medium">{formatMoney(row.item.price)}</span>
                      <span className="nums mt-0.5 block text-[10px] text-muted">
                        GP {row.currentGp !== null ? `${row.currentGp.toFixed(1)}%` : "—"}
                        {row.belowFloor ? " · below floor" : ""}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      {row.comp.min !== null ? (
                        <>
                          <span className="nums text-[12px]">
                            {row.comp.minCompetitor}: {formatMoney(row.comp.min)}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted">
                            <Chip
                              size="sm"
                              variant="soft"
                              color={
                                row.position === "Cheapest"
                                  ? "success"
                                  : row.position === "Above market"
                                    ? "danger"
                                    : "default"
                              }
                            >
                              {row.position}
                            </Chip>
                            index {row.comp.priceIndex?.toFixed(0) ?? "—"}
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-muted">No competitor prices</span>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      <span className="nums block text-[13px] font-bold">{formatMoney(row.proposed)}</span>
                      <span className="nums mt-0.5 block text-[10px] text-muted">
                        GP {row.proposedGp !== null ? `${row.proposedGp.toFixed(1)}%` : "—"}
                        {row.delta !== null && row.delta !== 0
                          ? ` · ${row.delta > 0 ? "+" : "−"}${formatMoney(Math.abs(row.delta))}`
                          : ""}
                      </span>
                    </Table.Cell>
                    <Table.Cell>
                      {row.monthlyDelta !== null ? (
                        <span
                          className={`nums text-[12px] ${row.monthlyDelta >= 0 ? "text-success" : "text-danger"}`}
                        >
                          {row.monthlyDelta >= 0 ? "+" : "−"}
                          {formatMoney(Math.abs(row.monthlyDelta))}
                          <span className="block text-[10px] text-muted">GP / month</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted">No velocity</span>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      <span className="block max-w-[260px] text-[11px] leading-relaxed text-muted">
                        {row.explanation}
                      </span>
                      {row.guardrail !== "none" && (
                        <Chip size="sm" variant="soft" color="warning" className="mt-1">
                          {row.guardrail.replace("_", " ")}
                        </Chip>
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
    </PanelCard>
  );
}
