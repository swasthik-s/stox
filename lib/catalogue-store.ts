"use client";

import { useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type { Item } from "@/lib/types";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { ghostSync } from "@/lib/ghost-sync/engine";
import { itemsRepository } from "@/lib/local-db/repositories/items";
import { syncMetaRepository } from "@/lib/local-db/repositories/sync-meta";
import {
  readCatalogueSnapshot,
  writeCatalogueSnapshot,
} from "@/lib/catalogue-cache";
import {
  ITEMMASTER_TABLE,
  countItemMasterRows,
  fetchItemMasterCatalogue,
  fetchItemMasterChanges,
  mapItemMasterRow,
  type ItemMasterRow,
} from "@/lib/supabase/itemmaster";

/**
 * One shared, live catalogue for the whole STOX app.
 *
 * Every module (Overview, Item Master, Item Fixer, Repricer, Risk, Orders,
 * Promotions, Reports, Approvals, AI Workspace) reads this single store, so a
 * row changed anywhere is visible everywhere without reloading the page.
 *
 * The sync is silent: nothing on screen says it is running, and a cold start
 * opens from the snapshot saved in IndexedDB, so it is already in sync.
 *
 * Four sync paths keep it fresh, all of them silent (no toasts, no chip):
 *  0. On start, the saved snapshot is shown at once, then one cheap pull asks
 *     whether the server changed anything; an unchanged server stops there.
 *  1. Supabase Realtime `postgres_changes` on `public.itemmaster`, applied
 *     per row as soon as the database changes (needs the realtime migration).
 *  2. A 60-second pull of rows where `updated_at > cursor`, one request when
 *     nothing changed, so it also works without Realtime enabled.
 *  3. A 10-minute row-count probe plus a 15-minute silent full reload, which
 *     heals anything the incremental paths missed while the tab was closed.
 *
 * Local edits made in the app stay in memory through syncs: an incremental
 * pull only touches rows the server actually changed, and the full reload is
 * skipped while un-saved local edits exist.
 */

export type CatalogueStatus = "idle" | "syncing" | "ready" | "blocked";

export type CatalogueState = {
  items: Item[];
  status: CatalogueStatus;
  loaded: number;
  total: number | null;
  lastSyncedAt: number | null;
  /** True when the Realtime channel is subscribed. */
  live: boolean;
  error: string | null;
};

const INITIAL: CatalogueState = {
  items: [],
  status: "idle",
  loaded: 0,
  total: null,
  lastSyncedAt: null,
  live: false,
  error: null,
};

const POLL_INTERVAL_MS = 60_000;
const FULL_REFRESH_INTERVAL_MS = 15 * 60_000;
const COUNT_CHECK_EVERY_TICKS = 10;

let state: CatalogueState = INITIAL;
const listeners = new Set<() => void>();

let started = false;
let syncing = false;
let channel: RealtimeChannel | null = null;
let ticks = 0;
let since: string | null = null;
let serverCount = 0;
let localChanges = 0;
let lastFullSyncAt = 0;

function publish(patch: Partial<CatalogueState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

let cacheTimer: number | null = null;
let cacheWriting = false;

/** Saves the catalogue in the background so the next visit opens instantly. */
function scheduleCacheWrite(): void {
  if (typeof window === "undefined") return;
  if (cacheTimer !== null) return;
  cacheTimer = window.setTimeout(() => {
    cacheTimer = null;
    void persistCache();
  }, 4_000);
}

async function persistCache(): Promise<void> {
  if (cacheWriting || state.items.length === 0) return;
  cacheWriting = true;
  try {
    await writeCatalogueSnapshot({
      items: state.items,
      total: state.total ?? serverCount,
      since,
      savedAt: Date.now(),
    });
  } finally {
    cacheWriting = false;
  }
}

/** Mirrors a completed full sync into the Dexie replica (GhostSync layer). */
async function persistToGhostSync(items: Item[], cursor: string | null): Promise<void> {
  try {
    await ghostSync.initialize();
    await itemsRepository.bulkUpsert(
      items.map((it) => ({ ...it, updatedAt: cursor, serverVersion: 1 }))
    );
    await syncMetaRepository.set("items", {
      lastCursor: cursor,
      lastSuccessfulSync: Date.now(),
      lastFullSync: Date.now(),
      syncStatus: "ready",
      highWatermark: cursor,
    });
  } catch {
    /* keep sync working */
  }
}

export function subscribeCatalogue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getCatalogueSnapshot(): CatalogueState {
  return state;
}

/** Reads the shared catalogue; every module sees the same array. */
export function useCatalogue(): CatalogueState {
  return useSyncExternalStore(subscribeCatalogue, getCatalogueSnapshot, getCatalogueSnapshot);
}

/**
 * Replaces or patches the shared items. Used by approvals, merges, inline edits
 * and the workspace restore, so every module sees the change immediately.
 */
export function setCatalogueItems(action: Item[] | ((prev: Item[]) => Item[])): void {
  const items = typeof action === "function" ? action(state.items) : action;
  if (items === state.items) return;
  localChanges += 1;
  publish({ items, loaded: items.length });
  scheduleCacheWrite();
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Unknown Supabase sync error";
}

async function fullSync(): Promise<void> {
  if (syncing || !isSupabaseConfigured) return;
  syncing = true;

  // Silent: the read publishes nothing until it is complete, so no module ever
  // shows a count climbing up row by row. The saved snapshot is then written
  // at once, and later visits open from it instead of reading again.
  try {
    const { items, total, since: cursor } = await fetchItemMasterCatalogue();
    if (items.length === 0) {
      publish({
        status: "blocked",
        error: `Row Level Security is hiding ${ITEMMASTER_TABLE}. Run supabase/migrations/202612010001_itemmaster_read.sql in the Supabase SQL editor.`,
      });
      return;
    }
    since = cursor;
    serverCount = total ?? items.length;
    localChanges = 0;
    lastFullSyncAt = Date.now();
    publish({
      status: "ready",
      items,
      loaded: items.length,
      total,
      lastSyncedAt: Date.now(),
      error: null,
    });
    void persistCache();
    void persistToGhostSync(items, cursor);
  } catch (cause) {
    publish({ status: state.items.length > 0 ? "ready" : "blocked", error: describe(cause) });
  } finally {
    syncing = false;
  }
}

async function pull(): Promise<void> {
  if (syncing || !since || !isSupabaseConfigured) return;
  syncing = true;

  try {
    const { rows, since: cursor } = await fetchItemMasterChanges(since);
    if (rows.length === 0) return;

    const items = state.items.slice();
    const index = new Map<string, number>();
    for (let i = 0; i < items.length; i += 1) index.set(items[i].id, i);

    let inserted = 0;
    for (const row of rows) {
      const item = mapItemMasterRow(row);
      const at = index.get(item.id);
      if (at === undefined) {
        index.set(item.id, items.length);
        items.push(item);
        inserted += 1;
      } else {
        items[at] = item;
      }
    }

    if (inserted > 0) serverCount += inserted;
    if (cursor) since = cursor;
    publish({
      status: "ready",
      items,
      loaded: items.length,
      lastSyncedAt: Date.now(),
      error: null,
    });
    scheduleCacheWrite();
    void (async () => {
      try {
        await ghostSync.initialize();
        await itemsRepository.bulkUpsert(
          rows.map((r) => {
            const it = mapItemMasterRow(r);
            return { ...it, updatedAt: r.updated_at, serverVersion: 1 };
          })
        );
        if (cursor) {
          await syncMetaRepository.set("items", {
            lastCursor: cursor,
            lastSuccessfulSync: Date.now(),
            syncStatus: "ready",
            highWatermark: cursor,
          });
        }
      } catch {
        /* keep sync working */
      }
    })();
  } catch (cause) {
    // Silent: a failed background pull keeps the last good catalogue.
    publish({ error: describe(cause) });
  } finally {
    syncing = false;
  }
}

async function checkRowCount(): Promise<void> {
  if (syncing || !isSupabaseConfigured) return;
  const count = await countItemMasterRows();
  // A higher count is new rows, which `pull` picks up on its own.
  if (count === null || count >= serverCount) return;
  serverCount = count;
  // A reload is the only way to notice deleted rows; skip it while the
  // operator has local edits in flight so their work is not thrown away.
  if (localChanges > 0) return;
  await fullSync();
}

function tick(): void {
  if (typeof document !== "undefined" && document.hidden) return;
  ticks += 1;
  void pull();
  if (ticks % COUNT_CHECK_EVERY_TICKS === 0) void checkRowCount();
  if (Date.now() - lastFullSyncAt >= FULL_REFRESH_INTERVAL_MS && localChanges === 0) {
    void fullSync();
  }
}

function applyServerRow(row: ItemMasterRow, inserted: boolean): void {
  if (!row || row.id === undefined || row.id === null) return;
  const item = mapItemMasterRow(row);
  const items = state.items.slice();

  let at = -1;
  for (let i = 0; i < items.length; i += 1) {
    if (items[i].id === item.id) {
      at = i;
      break;
    }
  }

  if (at === -1) {
    if (inserted) serverCount += 1;
    items.push(item);
  } else {
    items[at] = item;
  }

  publish({ status: "ready", items, loaded: items.length, lastSyncedAt: Date.now() });
  scheduleCacheWrite();
}

function removeServerRow(row: Partial<ItemMasterRow>): void {
  if (!row || row.id === undefined || row.id === null) return;
  const id = `im-${row.id}`;
  const items = state.items.filter((item) => item.id !== id);
  if (items.length === state.items.length) return;
  serverCount = Math.max(0, serverCount - 1);
  publish({ items, loaded: items.length, lastSyncedAt: Date.now() });
  scheduleCacheWrite();
}

function startRealtime(): void {
  const supabase = getSupabase();
  if (!supabase || channel) return;
  channel = supabase
    .channel("stox-itemmaster-live")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: ITEMMASTER_TABLE },
      (payload) => applyServerRow(payload.new as unknown as ItemMasterRow, true)
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: ITEMMASTER_TABLE },
      (payload) => applyServerRow(payload.new as unknown as ItemMasterRow, false)
    )
    .on(
      "postgres_changes",
      { event: "DELETE", schema: "public", table: ITEMMASTER_TABLE },
      (payload) => removeServerRow(payload.old as unknown as Partial<ItemMasterRow>)
    )
    .subscribe((status) => publish({ live: status === "SUBSCRIBED" }));
}

/**
 * Opens the app already in sync, then silently checks for changes.
 *
 * A saved snapshot is shown at once and one incremental request asks the
 * server whether anything changed; an unchanged server stops there. The row-count
 * probe then catches deletes, and the Realtime channel keeps it live.
 */
async function boot(): Promise<void> {
  void ghostSync.initialize();
  const snapshot = await readCatalogueSnapshot();

  if (snapshot && state.items.length === 0) {
    since = snapshot.since;
    serverCount = snapshot.total ?? snapshot.items.length;
    lastFullSyncAt = snapshot.savedAt || Date.now();
    localChanges = 0;
    publish({
      status: "ready",
      items: snapshot.items,
      loaded: snapshot.items.length,
      total: snapshot.total,
      lastSyncedAt: snapshot.savedAt,
      error: null,
    });
    void persistToGhostSync(snapshot.items, snapshot.since);
  }

  startRealtime();

  // No snapshot (first visit or a blocked browser store): read from scratch.
  if (!snapshot || !snapshot.since) {
    await fullSync();
    return;
  }

  // The change check: `pull` is one small request that returns no rows when
  // nothing changed, and the count probe notices deleted rows.
  await pull();
  await checkRowCount();
}

/**
 * Starts the shared sync exactly once per page load: the saved snapshot, the
 * change check, the Realtime channel and the 60-second background pull. Safe to
 * call from every module mount.
 */
export function ensureCatalogue(): void {
  if (started || typeof window === "undefined") return;
  started = true;

  if (!isSupabaseConfigured) {
    publish({
      status: "blocked",
      error:
        "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local.",
    });
    return;
  }

  void boot();
  window.setInterval(tick, POLL_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) tick();
  });
}
