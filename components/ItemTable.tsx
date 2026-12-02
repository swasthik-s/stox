"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Chip } from "@heroui/react";
import { Image as ImageIcon, ImagePlus, SearchX } from "lucide-react";
import { calcMarginPct, formatMoney } from "@/lib/retail-math";
import { proxiedImageUrl } from "@/lib/image-url";
import type { Item } from "@/lib/types";

export type CatalogThresholds = {
  lowCoverDays: number;
  expiryWarningDays: number;
  requireImage: boolean;
};

export type Tone = "default" | "accent" | "success" | "warning" | "danger";
export type StatusTag = { label: string; tone: Tone };

export type TableSelection = {
  /** Every row in the current view is selected (minus any exclusions). */
  all: boolean;
  ids: Set<string>;
  excluded: Set<string>;
};

export const EMPTY_SELECTION: TableSelection = { all: false, ids: new Set(), excluded: new Set() };

export function selectedRowCount(selection: TableSelection, rowCount: number): number {
  if (selection.all) return Math.max(0, rowCount - selection.excluded.size);
  return selection.ids.size;
}

export function isRowSelected(selection: TableSelection, id: string): boolean {
  return selection.all ? !selection.excluded.has(id) : selection.ids.has(id);
}

export function statusTags(item: Item, settings: CatalogThresholds): StatusTag[] {
  const tags: StatusTag[] = [];
  if (item.activePromotion) tags.push({ label: "Promo", tone: "accent" });
  if (item.cost === null || item.cost <= 0) tags.push({ label: "No cost", tone: "danger" });
  if ((item.stock ?? 0) < 0) tags.push({ label: "Negative", tone: "danger" });
  const daily = item.dailySales ?? 0;
  if (daily > 0) {
    const cover = Math.max(0, item.stock ?? 0) / daily;
    if (cover < settings.lowCoverDays) {
      tags.push({ label: `${cover.toFixed(1)}d cover`, tone: "warning" });
    }
  }
  if (
    item.expiryDays !== null &&
    item.expiryDays !== undefined &&
    item.expiryDays <= settings.expiryWarningDays
  ) {
    tags.push({ label: `Expiry ${item.expiryDays}d`, tone: "warning" });
  }
  if (settings.requireImage && !item.imageUrl) tags.push({ label: "No image", tone: "default" });
  return tags;
}

const ROW_HEIGHT = 60;
const OVERSCAN = 8;
const GRID =
  "grid grid-cols-[34px_minmax(260px,2.3fr)_minmax(150px,1.3fr)_118px_118px_118px_minmax(190px,1.5fr)] items-center gap-2 px-4";

function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      aria-label={label}
      onChange={onChange}
      onClick={(event) => event.stopPropagation()}
      style={{ accentColor: "var(--accent, #2563eb)" }}
      className="size-3.5 cursor-pointer"
    />
  );
}

function Thumb({ item }: { item: Item }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [item.imageUrl]);

  const isHttp = Boolean(item.imageUrl && /^https:\/\//.test(item.imageUrl));
  const isInline = Boolean(item.imageUrl && item.imageUrl.startsWith("data:image/"));
  if ((isHttp || isInline) && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={isInline ? item.imageUrl : proxiedImageUrl(item.imageUrl)}
        alt={item.name}
        width={32}
        height={32}
        loading="lazy"
        onError={() => setBroken(true)}
        className="size-8 shrink-0 rounded-md border border-separator bg-white object-contain"
      />
    );
  }
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-separator bg-surface-secondary text-muted">
      <ImageIcon className="size-4" aria-hidden />
    </span>
  );
}

type Props = {
  rows: Item[];
  rowTotal: number;
  thresholds: CatalogThresholds;
  selection: TableSelection;
  onToggleRow: (id: string) => void;
  onToggleAll: () => void;
  onOpenItem: (id: string) => void;
  onFixImage: (id: string) => void;
  /** Changes whenever the filter changes, so the viewport returns to the top. */
  resetKey: string;
};

export function ItemTable({
  rows,
  rowTotal,
  thresholds,
  selection,
  onToggleRow,
  onToggleAll,
  onOpenItem,
  onFixImage,
  resetKey,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(560);
  const [jump, setJump] = useState("");

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewport(el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
    setScrollTop(0);
  }, [resetKey]);

  function handleScroll(event: React.UIEvent<HTMLDivElement>) {
    const top = event.currentTarget.scrollTop;
    if (frameRef.current) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = 0;
      setScrollTop(top);
    });
  }

  const { start, end } = useMemo(() => {
    const from = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
    const to = Math.min(
      rows.length,
      Math.ceil((scrollTop + Math.max(viewport, ROW_HEIGHT)) / ROW_HEIGHT) + OVERSCAN
    );
    return { start: from, end: to };
  }, [scrollTop, viewport, rows.length]);

  const windowRows = useMemo(() => rows.slice(start, end), [rows, start, end]);

  const firstVisible = rows.length === 0 ? 0 : Math.floor(scrollTop / ROW_HEIGHT) + 1;
  const lastVisible = Math.min(
    rows.length,
    Math.ceil((scrollTop + Math.max(viewport, ROW_HEIGHT)) / ROW_HEIGHT)
  );

  function jumpToRow(event: React.FormEvent) {
    event.preventDefault();
    const target = Number(jump);
    if (!Number.isFinite(target) || rows.length === 0) return;
    const index = Math.min(rows.length, Math.max(1, Math.floor(target))) - 1;
    scrollRef.current?.scrollTo({ top: index * ROW_HEIGHT });
    setScrollTop(index * ROW_HEIGHT);
  }

  return (
    <>
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        role="grid"
        aria-label="Canonical item master"
        aria-rowcount={rows.length}
        className="relative max-h-[64vh] min-h-[340px] overflow-auto overscroll-contain"
      >
        <div className="min-w-[1100px]">
          <div
            role="row"
            className={`${GRID} sticky top-0 z-10 border-b border-separator bg-surface py-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted`}
          >
            <span role="columnheader">
              <Checkbox
                checked={selection.all && rows.length > 0}
                onChange={onToggleAll}
                label="Select all rows in this view"
              />
            </span>
            <span role="columnheader">Item</span>
            <span role="columnheader">Brand / category</span>
            <span role="columnheader">On hand</span>
            <span role="columnheader">Cost / WAC</span>
            <span role="columnheader">Price / GP</span>
            <span role="columnheader">Status</span>
          </div>

          {rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-20 text-center">
              <SearchX className="size-6 text-muted" aria-hidden />
              <p className="text-sm font-semibold text-foreground">No products match this view</p>
              <p className="max-w-md text-xs text-muted">
                Adjust the filters or search terms to widen the view.
              </p>
            </div>
          ) : (
            <div style={{ position: "relative", height: rows.length * ROW_HEIGHT }}>
              {windowRows.map((item, offset) => {
                const index = start + offset;
                const gp = calcMarginPct(item.cost, item.price);
                const tags = statusTags(item, thresholds);
                const checked = isRowSelected(selection, item.id);
                return (
                  <div
                    key={item.id}
                    role="row"
                    aria-rowindex={index + 2}
                    aria-selected={checked}
                    tabIndex={0}
                    onClick={() => onOpenItem(item.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") onOpenItem(item.id);
                    }}
                    style={{
                      position: "absolute",
                      top: index * ROW_HEIGHT,
                      height: ROW_HEIGHT,
                      left: 0,
                      right: 0,
                    }}
                    className={`${GRID} cursor-pointer border-b border-separator/60 hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none`}
                  >
                    <span role="gridcell" className="flex items-center">
                      <Checkbox
                        checked={checked}
                        onChange={() => onToggleRow(item.id)}
                        label={`Select ${item.name}`}
                      />
                    </span>

                    <span role="gridcell" className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        title="Fix image"
                        aria-label={`Fix image for ${item.name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          onFixImage(item.id);
                        }}
                        className="group relative shrink-0 rounded-md"
                      >
                        <Thumb item={item} />
                        <span className="absolute inset-0 hidden items-center justify-center rounded-md bg-black/45 text-white group-hover:flex">
                          <ImagePlus className="size-3.5" aria-hidden />
                        </span>
                      </button>
                      <span className="min-w-0">
                        <span className="block max-w-[300px] truncate text-[13px] font-semibold text-foreground">
                          {item.name || "Unnamed item"}
                        </span>
                        <span className="mono mt-0.5 block truncate text-[10px] text-muted">
                          {item.itemNumber ? `${item.itemNumber} · ` : ""}
                          {item.barcode}
                          {item.extraBarcodes && item.extraBarcodes.length > 1
                            ? ` (+${item.extraBarcodes.length - 1})`
                            : ""}
                        </span>
                      </span>
                    </span>

                    <span role="gridcell">
                      <span className="block truncate text-[12px] text-foreground">
                        {item.brand || "—"}
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-muted">
                        {item.category || "Uncategorised"}
                      </span>
                    </span>

                    <span role="gridcell">
                      <span
                        className={`nums block text-[12px] font-medium ${
                          (item.stock ?? 0) < 0 ? "text-danger" : "text-foreground"
                        }`}
                      >
                        {item.stock === null ? "—" : item.stock.toLocaleString()}{" "}
                        <span className="text-[9px] font-normal text-muted">
                          {item.baseUnit ?? "PCS"}
                        </span>
                      </span>
                      <span className="nums mt-0.5 block text-[10px] text-muted">
                        {item.dailySales ? `${item.dailySales}/day` : "no velocity"}
                      </span>
                    </span>

                    <span role="gridcell">
                      <span className="nums block text-[12px] text-foreground">
                        {formatMoney(item.cost)}
                      </span>
                      <span className="nums mt-0.5 block text-[10px] text-muted">
                        WAC {formatMoney(item.wac)}
                      </span>
                    </span>

                    <span role="gridcell">
                      <span className="nums block text-[12px] font-medium text-foreground">
                        {formatMoney(item.price)}
                      </span>
                      <span
                        className={`nums mt-0.5 block text-[10px] ${
                          gp !== null && gp < 0
                            ? "font-semibold text-danger"
                            : gp !== null && gp < 10
                              ? "text-warning"
                              : "text-muted"
                        }`}
                      >
                        {gp === null ? "GP —" : `${gp.toFixed(1)}% GP`}
                      </span>
                    </span>

                    <span role="gridcell">
                      {tags.length === 0 ? (
                        <Chip size="sm" variant="soft" color="success">
                          Healthy
                        </Chip>
                      ) : (
                        <span className="flex max-w-[210px] flex-wrap gap-1">
                          {tags.slice(0, 2).map((tag) => (
                            <Chip key={tag.label} size="sm" variant="soft" color={tag.tone}>
                              {tag.label}
                            </Chip>
                          ))}
                          {tags.length > 2 && (
                            <Chip size="sm" variant="soft" color="default">
                              +{tags.length - 2}
                            </Chip>
                          )}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-separator px-4 py-2 text-[11px] text-muted">
        <span className="nums">
          {rows.length === 0
            ? `0 of ${rowTotal.toLocaleString()} rows`
            : `Rows ${firstVisible.toLocaleString()}–${lastVisible.toLocaleString()} of ${rows.length.toLocaleString()} · ${windowRows.length} mounted`}
          {rows.length !== rowTotal ? ` · ${rowTotal.toLocaleString()} total SKUs` : ""}
        </span>
        <form onSubmit={jumpToRow} className="flex items-center gap-1.5">
          <input
            value={jump}
            onChange={(event) => setJump(event.target.value)}
            inputMode="numeric"
            placeholder="Row #"
            aria-label="Jump to row number"
            className="h-7 w-20 rounded-md border border-separator bg-surface px-2 text-[11px] text-foreground nums"
          />
          <button
            type="submit"
            disabled={rows.length === 0}
            className="h-7 rounded-md border border-separator bg-surface px-2 text-[11px] text-foreground hover:bg-surface-hover disabled:opacity-50"
          >
            Go
          </button>
        </form>
      </div>
    </>
  );
}
