"use client";

import { useEffect, useRef, useState } from "react";
import {
  Button,
  Input,
  Label,
  ListBox,
  Modal,
  NumberField,
  Select,
  Switch,
  TextField,
} from "@heroui/react";
import { Layers, Square } from "lucide-react";
import { BatchCancelled, runBatches, type BatchProgress } from "@/lib/batch-jobs";
import type { Item, ItemBulkUpdate } from "@/lib/types";

type BulkKind = "category" | "brand" | "supplier" | "kvi" | "price" | "cost";

const KINDS: { id: BulkKind; label: string; hint: string }[] = [
  { id: "category", label: "Set category", hint: "Reassign every target to one department." },
  { id: "brand", label: "Set brand", hint: "Normalise brand naming across the selection." },
  { id: "supplier", label: "Set supplier", hint: "Align purchasing ownership in one pass." },
  { id: "kvi", label: "Set KVI flag", hint: "Mark the selection as Key Value Items (or clear it)." },
  { id: "price", label: "Adjust selling price", hint: "Apply a percentage move to every priced item." },
  { id: "cost", label: "Adjust unit cost", hint: "Apply a percentage move to every costed item." },
];

const BATCH_SIZES = ["500", "2500", "10000"];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

type Props = {
  isOpen: boolean;
  count: number;
  getTargets: () => Item[];
  onClose: () => void;
  onApply: (updates: ItemBulkUpdate[], reason: string) => void;
};

export function BulkEditDialog({ isOpen, count, getTargets, onClose, onApply }: Props) {
  const [kind, setKind] = useState<BulkKind>("category");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [supplier, setSupplier] = useState("");
  const [kvi, setKvi] = useState(true);
  const [pct, setPct] = useState(-5);
  const [batchSize, setBatchSize] = useState(2500);
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setProgress(null);
    setError("");
    abortRef.current?.abort();
  }, [isOpen]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const active = KINDS.find((option) => option.id === kind) ?? KINDS[0];
  const running = progress !== null && progress.done < progress.total;

  function buildPatch(item: Item): Partial<Item> | null {
    switch (kind) {
      case "category": {
        const value = category.trim();
        return value ? { category: value } : null;
      }
      case "brand": {
        const value = brand.trim();
        return { brand: value || undefined };
      }
      case "supplier": {
        const value = supplier.trim();
        return { supplierName: value || undefined };
      }
      case "kvi":
        return { isKvi: kvi };
      case "price": {
        if (item.price === null || item.price <= 0) return null;
        const next = round2(item.price * (1 + pct / 100));
        return next > 0 ? { price: next } : null;
      }
      case "cost": {
        if (item.cost === null || item.cost <= 0) return null;
        const next = round2(item.cost * (1 + pct / 100));
        return next > 0 ? { cost: next } : null;
      }
      default:
        return null;
    }
  }

  function describe(updates: number): string {
    switch (kind) {
      case "category":
        return `Category set to “${category.trim()}” on ${updates.toLocaleString()} SKUs`;
      case "brand":
        return brand.trim()
          ? `Brand set to “${brand.trim()}” on ${updates.toLocaleString()} SKUs`
          : `Brand cleared on ${updates.toLocaleString()} SKUs`;
      case "supplier":
        return supplier.trim()
          ? `Supplier set to “${supplier.trim()}” on ${updates.toLocaleString()} SKUs`
          : `Supplier cleared on ${updates.toLocaleString()} SKUs`;
      case "kvi":
        return `KVI ${kvi ? "enabled" : "cleared"} on ${updates.toLocaleString()} SKUs`;
      case "price":
        return `Selling price ${pct >= 0 ? "+" : ""}${pct}% on ${updates.toLocaleString()} SKUs`;
      case "cost":
        return `Unit cost ${pct >= 0 ? "+" : ""}${pct}% on ${updates.toLocaleString()} SKUs`;
      default:
        return `Bulk update on ${updates.toLocaleString()} SKUs`;
    }
  }

  async function submit() {
    if (running) return;
    if (kind === "category" && !category.trim()) {
      setError("Enter a category name first.");
      return;
    }
    if ((kind === "price" || kind === "cost") && (!Number.isFinite(pct) || pct === 0)) {
      setError("Enter a non-zero percentage.");
      return;
    }

    const targets = getTargets();
    if (targets.length === 0) {
      setError("Nothing is selected.");
      return;
    }

    setError("");
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ done: 0, total: targets.length, pct: 0 });

    const updates: ItemBulkUpdate[] = [];
    // Uniform edits reuse one patch object; price/cost edits build per row.
    const sharedPatch = kind === "price" || kind === "cost" ? null : buildPatch(targets[0]);

    try {
      await runBatches(
        targets.length,
        (start, end) => {
          for (let index = start; index < end; index += 1) {
            const item = targets[index];
            const patch = sharedPatch ?? buildPatch(item);
            if (patch) updates.push({ id: item.id, patch });
          }
        },
        {
          chunkSize: batchSize,
          signal: controller.signal,
          onProgress: setProgress,
        }
      );

      if (updates.length === 0) {
        setError("No items matched — check the selection or the value.");
        setProgress(null);
        return;
      }

      onApply(updates, describe(updates.length));
      setProgress(null);
      onClose();
    } catch (cause) {
      if (cause instanceof BatchCancelled) {
        setProgress(null);
        return;
      }
      setError(cause instanceof Error ? cause.message : "Bulk update failed.");
      setProgress(null);
    }
  }

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open && !running) onClose();
      }}
      variant="blur"
    >
      <Modal.Container size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Batch edit</Modal.Heading>
          </Modal.Header>
          <Modal.Body>
            <p className="mb-4 text-xs text-muted">
              Applies one change to <strong className="text-foreground">{count.toLocaleString()}</strong>{" "}
              selected SKUs. Work runs in batches of {batchSize.toLocaleString()} rows and yields
              between batches, so the table stays responsive.
            </p>

            <div className="flex flex-col gap-3">
              <div>
                <p className="mb-1 text-[11px] text-muted">Operation</p>
                <Select
                  aria-label="Bulk operation"
                  value={kind}
                  onChange={(key) => {
                    setKind((key as BulkKind) ?? "category");
                    setError("");
                  }}
                >
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      {KINDS.map((option) => (
                        <ListBox.Item key={option.id} id={option.id} textValue={option.label}>
                          {option.label}
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>
                <p className="mt-1 text-[10px] text-muted">{active.hint}</p>
              </div>

              {kind === "category" && (
                <TextField aria-label="Category" value={category} onChange={setCategory}>
                  <Label className="text-[11px] text-muted">New category</Label>
                  <Input placeholder="e.g. Dairy & Chilled" />
                </TextField>
              )}

              {kind === "brand" && (
                <TextField aria-label="Brand" value={brand} onChange={setBrand}>
                  <Label className="text-[11px] text-muted">New brand (leave blank to clear)</Label>
                  <Input placeholder="e.g. Almarai" />
                </TextField>
              )}

              {kind === "supplier" && (
                <TextField aria-label="Supplier" value={supplier} onChange={setSupplier}>
                  <Label className="text-[11px] text-muted">New supplier (leave blank to clear)</Label>
                  <Input placeholder="e.g. Gulf Distribution LLC" />
                </TextField>
              )}

              {kind === "kvi" && (
                <div className="flex items-center justify-between gap-3 rounded-md border border-separator bg-surface-secondary px-3 py-2.5">
                  <div>
                    <p className="text-[13px] font-medium text-foreground">Key Value Item</p>
                    <p className="text-[11px] text-muted">Repricer price-matches KVI products</p>
                  </div>
                  <Switch isSelected={kvi} onChange={setKvi} size="sm" aria-label="Key Value Item">
                    <Switch.Content>
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                    </Switch.Content>
                  </Switch>
                </div>
              )}

              {(kind === "price" || kind === "cost") && (
                <NumberField
                  aria-label="Percentage change"
                  minValue={-90}
                  maxValue={500}
                  step={0.5}
                  value={pct}
                  onChange={(value) => setPct(value ?? 0)}
                >
                  <Label className="text-[11px] text-muted">
                    Percentage change ({kind === "price" ? "selling price" : "unit cost"})
                  </Label>
                  <NumberField.Group>
                    <NumberField.Input />
                  </NumberField.Group>
                </NumberField>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="mb-1 text-[11px] text-muted">Batch size (rows)</p>
                  <Select
                    aria-label="Batch size"
                    value={String(batchSize)}
                    onChange={(key) => setBatchSize(Number(key ?? 2500) || 2500)}
                  >
                    <Select.Trigger>
                      <Select.Value />
                      <Select.Indicator />
                    </Select.Trigger>
                    <Select.Popover>
                      <ListBox>
                        {BATCH_SIZES.map((size) => (
                          <ListBox.Item key={size} id={size} textValue={`${size} rows`}>
                            {Number(size).toLocaleString()} rows
                            <ListBox.ItemIndicator />
                          </ListBox.Item>
                        ))}
                      </ListBox>
                    </Select.Popover>
                  </Select>
                </div>
                <div className="flex items-end">
                  <p className="text-[10px] text-muted">
                    ~{Math.max(1, Math.ceil(count / batchSize)).toLocaleString()} batches
                  </p>
                </div>
              </div>

              {progress && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-muted">
                    <span className="nums">
                      {progress.done.toLocaleString()} / {progress.total.toLocaleString()} rows
                    </span>
                    <span>{progress.pct}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-secondary">
                    <div
                      className="h-full rounded-full bg-accent transition-all"
                      style={{ width: `${progress.pct}%` }}
                    />
                  </div>
                </div>
              )}

              {error && (
                <p className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-[11px] text-danger-soft-foreground">
                  {error}
                </p>
              )}
            </div>
          </Modal.Body>
          <Modal.Footer className="justify-between">
            <span className="flex items-center gap-1.5 text-[10px] text-muted">
              <Layers className="size-3.5" aria-hidden />
              {count.toLocaleString()} selected
            </span>
            <div className="flex gap-2">
              {running ? (
                <Button
                  variant="secondary"
                  onPress={() => abortRef.current?.abort()}
                >
                  <Square className="size-3.5" aria-hidden /> Stop
                </Button>
              ) : (
                <Button variant="tertiary" onPress={onClose}>
                  Cancel
                </Button>
              )}
              <Button onPress={submit} isDisabled={running || count === 0}>
                {running ? "Applying…" : "Apply batch"}
              </Button>
            </div>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
