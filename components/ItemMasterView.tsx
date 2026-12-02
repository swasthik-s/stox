"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  Input,
  Label,
  ListBox,
  Modal,
  NumberField,
  SearchField,
  Select,
  Switch,
  TextField,
} from "@heroui/react";
import {
  AlertTriangle,
  ChevronDown,
  Download,
  ListChecks,
  Plus,
  Settings2,
  Sparkles,
} from "lucide-react";
import { downloadCsvBatched } from "@/lib/csv";
import { analyzeCatalogue } from "@/lib/catalog-analytics";
import { calcMarginPct, formatMoney } from "@/lib/retail-math";
import { Item, ItemBulkUpdate, PackagingUnit } from "@/lib/types";
import { ImageFixDialog } from "@/components/ImageFixDialog";
import { BulkImageFinder, type ImageBatchUpdate } from "@/components/BulkImageFinder";
import { BulkEditDialog } from "@/components/BulkEditDialog";
import { CatalogAnalytics } from "@/components/CatalogAnalytics";
import {
  EMPTY_SELECTION,
  ItemTable,
  selectedRowCount,
  statusTags,
  type CatalogThresholds,
  type TableSelection,
} from "@/components/ItemTable";
import { CellNumberInput } from "@/components/ui";
import { STORAGE_KEYS, usePersistedState } from "@/lib/use-persisted-state";

type Props = {
  items: Item[];
  filtered: Item[];
  onAddItem: (item: Omit<Item, "id">) => void;
  onUpdateItem: (id: string, patch: Partial<Item>, reason?: string) => void;
  onOpenItem?: (id: string) => void;
  onApplyImages?: (updates: ImageBatchUpdate[]) => void;
  onBulkUpdate?: (updates: ItemBulkUpdate[], reason: string) => void;
};

type CatalogSettings = {
  lowCoverDays: number;
  expiryWarningDays: number;
  requireImage: boolean;
  defaultBaseUnit: PackagingUnit;
};

const DEFAULT_SETTINGS: CatalogSettings = {
  lowCoverDays: 7,
  expiryWarningDays: 21,
  requireImage: true,
  defaultBaseUnit: "PCS",
};

const UNITS: PackagingUnit[] = ["PCS", "INNER", "OUTER", "KG", "BOX", "PACK"];

const CSV_HEADERS = [
  "Item Number",
  "Barcode",
  "Item Name",
  "Brand",
  "Category",
  "Base Unit",
  "Stock",
  "Outer Stock",
  "Cost",
  "WAC",
  "Selling Price",
  "GP %",
  "Daily Sales",
  "Expiry Days",
  "Supplier",
  "Promotion",
];

export function ItemMasterView({
  items,
  filtered,
  onAddItem,
  onUpdateItem,
  onOpenItem,
  onApplyImages,
  onBulkUpdate,
}: Props) {
  const [settings, setSettings] = usePersistedState<CatalogSettings>(
    STORAGE_KEYS.catalogSettings,
    DEFAULT_SETTINGS
  );
  const [showInsights, setShowInsights] = usePersistedState<boolean>(
    STORAGE_KEYS.catalogInsights,
    false
  );
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [brandFilter, setBrandFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [showAdd, setShowAdd] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [imageFixId, setImageFixId] = useState<string | null>(null);
  const [selection, setSelection] = useState<TableSelection>(EMPTY_SELECTION);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkFinder, setBulkFinder] = useState<{ open: boolean; mode: "auto" | "review" }>({
    open: false,
    mode: "auto",
  });
  const [exportProgress, setExportProgress] = useState<{
    done: number;
    total: number;
    pct: number;
  } | null>(null);
  const imageFixItem = useMemo(
    () => (imageFixId ? items.find((i) => i.id === imageFixId) ?? null : null),
    [items, imageFixId]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.category.trim()) set.add(i.category.trim());
    });
    return Array.from(set).sort();
  }, [items]);

  const brands = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.brand?.trim()) set.add(i.brand.trim());
    });
    return Array.from(set).sort();
  }, [items]);

  const thresholds: CatalogThresholds = useMemo(
    () => ({
      lowCoverDays: settings.lowCoverDays,
      expiryWarningDays: settings.expiryWarningDays,
      requireImage: settings.requireImage,
    }),
    [settings.lowCoverDays, settings.expiryWarningDays, settings.requireImage]
  );

  // Building the searchable text once per catalogue beats rebuilding 300k
  // haystack strings on every keystroke, which is what made search sluggish.
  const searchIndex = useMemo(() => {
    const index = new Array<string>(filtered.length);
    for (let i = 0; i < filtered.length; i++) {
      const item = filtered[i];
      index[i] = `${item.name} ${item.barcode} ${item.itemNumber ?? ""} ${
        item.brand ?? ""
      } ${item.category}`.toLowerCase();
    }
    return index;
  }, [filtered]);

  const visible = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const needsCategory = categoryFilter !== "ALL";
    const needsBrand = brandFilter !== "ALL";
    const needsStatus = statusFilter !== "ALL";
    const out: Item[] = [];

    for (let i = 0; i < filtered.length; i++) {
      const item = filtered[i];
      if (needsCategory && item.category.trim() !== categoryFilter) continue;
      if (needsBrand && (item.brand ?? "").trim() !== brandFilter) continue;
      if (q && !searchIndex[i].includes(q)) continue;

      if (needsStatus) {
        if (statusFilter === "attention" && statusTags(item, thresholds).length === 0) {
          continue;
        }
        if (statusFilter === "no_image" && item.imageUrl) continue;
        if (statusFilter === "promo" && !item.activePromotion) continue;
        if (statusFilter === "kvi" && !item.isKvi) continue;
      }

      out.push(item);
    }

    return out;
  }, [
    filtered,
    searchIndex,
    deferredQuery,
    categoryFilter,
    brandFilter,
    statusFilter,
    thresholds,
  ]);

  const analytics = useMemo(
    () => analyzeCatalogue(items, thresholds),
    [items, thresholds]
  );

  // A new filter starts a new selection; stale ids would be invisible.
  useEffect(() => {
    setSelection(EMPTY_SELECTION);
  }, [query, categoryFilter, brandFilter, statusFilter]);

  const selectionCount = selectedRowCount(selection, visible.length);

  const selectedItems = useMemo(() => {
    if (selection.all) {
      if (selection.excluded.size === 0) return visible;
      return visible.filter((item) => !selection.excluded.has(item.id));
    }
    if (selection.ids.size === 0) return [];
    return visible.filter((item) => selection.ids.has(item.id));
  }, [visible, selection]);

  function toggleRow(id: string) {
    setSelection((prev) => {
      if (prev.all) {
        const excluded = new Set(prev.excluded);
        if (excluded.has(id)) excluded.delete(id);
        else excluded.add(id);
        return { ...prev, excluded };
      }
      const ids = new Set(prev.ids);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      return { ...prev, ids };
    });
  }

  function toggleAll() {
    setSelection((prev) =>
      prev.all
        ? { all: false, ids: new Set(), excluded: new Set() }
        : { all: true, ids: new Set(), excluded: new Set() }
    );
  }

  function applyBulk(updates: ItemBulkUpdate[], reason: string) {
    if (updates.length === 0) return;
    if (onBulkUpdate) {
      onBulkUpdate(updates, reason);
    } else {
      updates.forEach((update) => onUpdateItem(update.id, update.patch, reason));
    }
    setSelection(EMPTY_SELECTION);
  }

  async function exportCsv() {
    if (exportProgress) return;
    setExportProgress({ done: 0, total: visible.length, pct: 0 });
    try {
      await downloadCsvBatched(
        "stox-item-master.csv",
        CSV_HEADERS,
        visible.length,
        (index) => {
          const item = visible[index];
          return [
            item.itemNumber ?? "",
            item.barcode,
            item.name,
            item.brand ?? "",
            item.category,
            item.baseUnit ?? "PCS",
            item.stock ?? "",
            item.outerStock ?? "",
            item.cost ?? "",
            item.wac ?? "",
            item.price ?? "",
            calcMarginPct(item.cost, item.price)?.toFixed(2) ?? "",
            item.dailySales ?? "",
            item.expiryDays ?? "",
            item.supplierName ?? "",
            item.activePromotion ?? "",
          ];
        },
        { chunkSize: 5000, onProgress: setExportProgress }
      );
    } finally {
      setExportProgress(null);
    }
  }

  const filtering = query !== deferredQuery;

  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-visible">
        <Button
          variant="ghost"
          fullWidth
          aria-expanded={showInsights}
          aria-controls="catalogue-insights"
          onPress={() => setShowInsights(!showInsights)}
          className="h-auto justify-between rounded-lg px-5 py-3"
        >
          <span className="flex min-w-0 items-center gap-2">
            <ChevronDown
              className={`size-4 shrink-0 transition-transform ${
                showInsights ? "" : "-rotate-90"
              }`}
              aria-hidden
            />
            <span className="text-[13px] font-semibold">Catalogue insights</span>
            <span className="hidden text-[10px] text-muted sm:inline">
              {showInsights ? "Hide analytics" : "Show analytics"}
            </span>
          </span>
          <span className="nums flex items-center gap-2 text-[11px] text-muted">
            <span>{analytics.skus.toLocaleString()} SKUs</span>
            <span>·</span>
            <span>{formatMoney(analytics.inventoryValue)} at cost</span>
            {analytics.attention > 0 && (
              <>
                <span>·</span>
                <span className="text-warning">
                  {analytics.attention.toLocaleString()} need attention
                </span>
              </>
            )}
          </span>
        </Button>
      </Card>

      {showInsights && (
        <div id="catalogue-insights">
          <CatalogAnalytics
            analytics={analytics}
            lowCoverDays={settings.lowCoverDays}
            expiryWarningDays={settings.expiryWarningDays}
          />
        </div>
      )}

      <Card className="overflow-visible">
        <Card.Header className="flex flex-col gap-3 border-b border-separator px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <Card.Title className="text-[15px] font-semibold" render={(props) => <h2 {...props} />}>
                Canonical Item Master
              </Card.Title>
              <Card.Description className="mt-0.5 text-xs">
                Virtualised grid for the whole catalogue — filters, selection and batch edits stay
                fast at 300k+ SKUs.
              </Card.Description>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onPress={() => setBulkEditOpen(true)}
                isDisabled={selectionCount === 0}
              >
                <ListChecks className="size-4" aria-hidden />
                Batch edit{selectionCount > 0 ? ` (${selectionCount.toLocaleString()})` : ""}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onPress={() => setBulkFinder({ open: true, mode: "auto" })}
                isDisabled={items.length === 0}
              >
                <Sparkles className="size-4" aria-hidden /> Auto-find images
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onPress={exportCsv}
                isDisabled={visible.length === 0 || Boolean(exportProgress)}
              >
                <Download className="size-4" aria-hidden />
                {exportProgress ? `Exporting ${exportProgress.pct}%` : "Export"}
              </Button>
              <Button
                isIconOnly
                variant="secondary"
                size="sm"
                aria-label="Catalogue settings"
                onPress={() => setShowSettings(true)}
              >
                <Settings2 className="size-4" aria-hidden />
              </Button>
              <Button variant="secondary" size="sm" onPress={() => setShowAdd(true)}>
                <Plus className="size-4" aria-hidden /> Add item
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SearchField
              aria-label="Search catalogue"
              value={query}
              onChange={setQuery}
              className="w-full sm:w-72"
            >
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input placeholder="Search name, SKU, barcode, brand" />
                <SearchField.ClearButton />
              </SearchField.Group>
            </SearchField>

            <Select
              aria-label="Filter by category"
              className="w-44"
              value={categoryFilter}
              onChange={(key) => setCategoryFilter(key == null ? "ALL" : String(key))}
            >
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  <ListBox.Item id="ALL" textValue="All categories">
                    All categories
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                  {categories.map((c) => (
                    <ListBox.Item key={c} id={c} textValue={c}>
                      {c}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>

            <Select
              aria-label="Filter by brand"
              className="w-40"
              value={brandFilter}
              onChange={(key) => setBrandFilter(key == null ? "ALL" : String(key))}
            >
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  <ListBox.Item id="ALL" textValue="All brands">
                    All brands
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                  {brands.map((b) => (
                    <ListBox.Item key={b} id={b} textValue={b}>
                      {b}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>

            <Select
              aria-label="Filter by status"
              className="w-44"
              value={statusFilter}
              onChange={(key) => setStatusFilter(key == null ? "ALL" : String(key))}
            >
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  <ListBox.Item id="ALL" textValue="Any status">
                    Any status
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                  <ListBox.Item id="attention" textValue="Needs attention">
                    Needs attention
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                  <ListBox.Item id="no_image" textValue="Missing image">
                    Missing image
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                  <ListBox.Item id="promo" textValue="On promotion">
                    On promotion
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                  <ListBox.Item id="kvi" textValue="KVI items">
                    KVI items
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                </ListBox>
              </Select.Popover>
            </Select>

            <span className="ms-auto text-xs text-muted nums">
              {filtering ? "Filtering…" : `${visible.length.toLocaleString()} of ${items.length.toLocaleString()} SKUs`}
            </span>
          </div>

          {selectionCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-accent/30 bg-accent-soft px-3 py-1.5 text-[11px]">
              <span className="nums font-semibold">{selectionCount.toLocaleString()} selected</span>
              <span className="text-muted">·</span>
              <Button size="sm" variant="secondary" onPress={() => setBulkEditOpen(true)}>
                Batch edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onPress={() => setBulkFinder({ open: true, mode: "auto" })}
              >
                Find images
              </Button>
              <Button size="sm" variant="ghost" onPress={() => setSelection(EMPTY_SELECTION)}>
                Clear selection
              </Button>
              <span className="ms-auto text-[10px] text-muted">
                Edits apply in batches and stay on this device until approved/exported
              </span>
            </div>
          )}
        </Card.Header>

        <Card.Content className="p-0">
          <ItemTable
            rows={visible}
            rowTotal={items.length}
            thresholds={thresholds}
            selection={selection}
            onToggleRow={toggleRow}
            onToggleAll={toggleAll}
            onOpenItem={(id) => onOpenItem?.(id)}
            onFixImage={setImageFixId}
            resetKey={`${deferredQuery}|${categoryFilter}|${brandFilter}|${statusFilter}`}
          />
        </Card.Content>
      </Card>

      <BulkEditDialog
        isOpen={bulkEditOpen}
        count={selectionCount}
        getTargets={() => selectedItems}
        onClose={() => setBulkEditOpen(false)}
        onApply={applyBulk}
      />

      <BulkImageFinder
        items={items}
        viewItems={selectionCount > 0 ? selectedItems : visible}
        initialScope={selectionCount > 0 ? "view" : "missing"}
        isOpen={bulkFinder.open}
        initialMode={bulkFinder.mode}
        onClose={() => setBulkFinder((prev) => ({ ...prev, open: false }))}
        onApplyImages={(updates) => onApplyImages?.(updates)}
      />

      <ImageFixDialog
        item={imageFixItem}
        isOpen={Boolean(imageFixItem)}
        onClose={() => setImageFixId(null)}
        onApply={(patch) => {
          if (!imageFixItem) return;
          onUpdateItem(imageFixItem.id, patch, `Image set from ${patch.imageSource}`);
        }}
        onRemove={() => {
          if (!imageFixItem) return;
          onUpdateItem(
            imageFixItem.id,
            { imageUrl: undefined, imageSource: undefined, imageConfidence: null },
            "Image removed"
          );
        }}
      />

      <AddItemModal
        isOpen={showAdd}
        defaultBaseUnit={settings.defaultBaseUnit}
        onClose={() => setShowAdd(false)}
        onAddItem={onAddItem}
      />

      <CatalogSettingsModal
        isOpen={showSettings}
        settings={settings}
        onClose={() => setShowSettings(false)}
        onChange={setSettings}
      />
    </div>
  );
}

function AddItemModal({
  isOpen,
  defaultBaseUnit,
  onClose,
  onAddItem,
}: {
  isOpen: boolean;
  defaultBaseUnit: PackagingUnit;
  onClose: () => void;
  onAddItem: (item: Omit<Item, "id">) => void;
}) {
  const [draft, setDraft] = useState({
    itemNumber: "",
    barcode: "",
    name: "",
    brand: "",
    category: "",
    stock: "",
    cost: "",
    price: "",
  });

  function submit() {
    if (!draft.barcode.trim() && !draft.name.trim()) return;
    const costValue = draft.cost.trim() ? Number(draft.cost) : null;
    onAddItem({
      itemNumber: draft.itemNumber.trim() || undefined,
      barcode: draft.barcode.trim(),
      name: draft.name.trim() || "Unnamed item",
      brand: draft.brand.trim() || undefined,
      category: draft.category.trim(),
      baseUnit: defaultBaseUnit,
      stock: draft.stock.trim() ? Number(draft.stock) : null,
      cost: costValue,
      wac: costValue,
      price: draft.price.trim() ? Number(draft.price) : null,
      packSize: 1,
    });
    setDraft({
      itemNumber: "",
      barcode: "",
      name: "",
      brand: "",
      category: "",
      stock: "",
      cost: "",
      price: "",
    });
    onClose();
  }

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} variant="blur">
      <Modal.Container size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Add catalogue item</Modal.Heading>
          </Modal.Header>
          <Modal.Body>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                aria-label="Item number"
                value={draft.itemNumber}
                onChange={(v) => setDraft({ ...draft, itemNumber: v })}
              >
                <Label className="text-[11px] text-muted">Item number</Label>
                <Input placeholder="e.g. ITR-1011" />
              </TextField>
              <TextField
                aria-label="Barcode"
                value={draft.barcode}
                onChange={(v) => setDraft({ ...draft, barcode: v })}
              >
                <Label className="text-[11px] text-muted">Barcode</Label>
                <Input placeholder="0629100300112" className="mono" />
              </TextField>
              <TextField
                aria-label="Name"
                className="sm:col-span-2"
                value={draft.name}
                onChange={(v) => setDraft({ ...draft, name: v })}
              >
                <Label className="text-[11px] text-muted">Product name</Label>
                <Input placeholder="Product name" />
              </TextField>
              <TextField
                aria-label="Brand"
                value={draft.brand}
                onChange={(v) => setDraft({ ...draft, brand: v })}
              >
                <Label className="text-[11px] text-muted">Brand</Label>
                <Input placeholder="Brand" />
              </TextField>
              <TextField
                aria-label="Category"
                value={draft.category}
                onChange={(v) => setDraft({ ...draft, category: v })}
              >
                <Label className="text-[11px] text-muted">Category</Label>
                <Input placeholder="Dairy & Chilled" />
              </TextField>
              <div>
                <p className="mb-1 text-[11px] text-muted">Stock ({defaultBaseUnit})</p>
                <CellNumberInput
                  aria-label="Stock"
                  value={draft.stock ? Number(draft.stock) : null}
                  className="w-full"
                  onValueChange={(v) => setDraft({ ...draft, stock: v === null ? "" : String(v) })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="mb-1 text-[11px] text-muted">Cost</p>
                  <CellNumberInput
                    aria-label="Cost"
                    value={draft.cost ? Number(draft.cost) : null}
                    step={0.01}
                    min={0}
                    className="w-full"
                    onValueChange={(v) => setDraft({ ...draft, cost: v === null ? "" : String(v) })}
                  />
                </div>
                <div>
                  <p className="mb-1 text-[11px] text-muted">Price</p>
                  <CellNumberInput
                    aria-label="Price"
                    value={draft.price ? Number(draft.price) : null}
                    step={0.01}
                    min={0}
                    className="w-full"
                    onValueChange={(v) => setDraft({ ...draft, price: v === null ? "" : String(v) })}
                  />
                </div>
              </div>
            </div>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={onClose}>
              Cancel
            </Button>
            <Button onPress={submit}>Add item</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function CatalogSettingsModal({
  isOpen,
  settings,
  onClose,
  onChange,
}: {
  isOpen: boolean;
  settings: CatalogSettings;
  onClose: () => void;
  onChange: (next: CatalogSettings) => void;
}) {
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} variant="blur">
      <Modal.Container size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Catalogue settings</Modal.Heading>
          </Modal.Header>
          <Modal.Body>
            <p className="mb-4 text-xs text-muted">
              These thresholds drive the Item Master analytics, status chips and filters, and are
              saved in this browser.
            </p>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <NumberField
                  aria-label="Low cover days"
                  minValue={1}
                  maxValue={90}
                  value={settings.lowCoverDays}
                  onChange={(v) => onChange({ ...settings, lowCoverDays: v ?? 7 })}
                >
                  <Label className="text-[11px] text-muted">Low stock cover (days)</Label>
                  <NumberField.Group>
                    <NumberField.Input />
                  </NumberField.Group>
                </NumberField>
                <NumberField
                  aria-label="Expiry warning days"
                  minValue={1}
                  maxValue={365}
                  value={settings.expiryWarningDays}
                  onChange={(v) => onChange({ ...settings, expiryWarningDays: v ?? 21 })}
                >
                  <Label className="text-[11px] text-muted">Expiry warning (days)</Label>
                  <NumberField.Group>
                    <NumberField.Input />
                  </NumberField.Group>
                </NumberField>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-separator bg-surface-secondary px-3 py-2.5">
                <div>
                  <p className="text-[13px] font-medium text-foreground">Require product images</p>
                  <p className="text-[11px] text-muted">Flag items with no verified image</p>
                </div>
                <Switch
                  isSelected={settings.requireImage}
                  onChange={(selected) => onChange({ ...settings, requireImage: selected })}
                  size="sm"
                  aria-label="Require product images"
                >
                  <Switch.Content>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                  </Switch.Content>
                </Switch>
              </div>

              <div>
                <p className="mb-1 text-[11px] text-muted">Default unit for new items</p>
                <Select
                  aria-label="Default base unit"
                  value={settings.defaultBaseUnit}
                  onChange={(key) =>
                    onChange({
                      ...settings,
                      defaultBaseUnit: (key as PackagingUnit) ?? "PCS",
                    })
                  }
                >
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      {UNITS.map((u) => (
                        <ListBox.Item key={u} id={u} textValue={u}>
                          {u}
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>
              </div>

              {!settings.requireImage && (
                <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-[11px] text-warning-soft-foreground">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  Missing-image flags are hidden while this option is off.
                </div>
              )}
            </div>
          </Modal.Body>
          <Modal.Footer className="justify-between">
            <Button variant="ghost" onPress={() => onChange(DEFAULT_SETTINGS)}>
              Reset defaults
            </Button>
            <Button onPress={onClose}>Done</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
