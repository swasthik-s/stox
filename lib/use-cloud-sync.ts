"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isSupabaseConfigured, workspaceSlug } from "@/lib/supabase/client";
import {
  CloudSnapshot,
  CloudSyncError,
  fetchWorkspace,
  saveWorkspace,
  type WorkspaceState,
} from "@/lib/supabase/workspace";

export type SyncStatus =
  | "disabled"
  | "connecting"
  | "syncing"
  | "synced"
  | "error"
  | "offline";

export type CloudSync = {
  configured: boolean;
  workspace: string;
  isPublic: boolean;
  status: SyncStatus;
  error: string | null;
  errorHint: string | null;
  lastSyncedAt: Date | null;
  revision: number | null;
  hasCloudData: boolean;
  pull: () => Promise<void>;
  push: () => Promise<void>;
  pushSnapshot: (snapshot: WorkspaceState) => Promise<void>;
  retry: () => Promise<void>;
  dismissError: () => void;
};

type Options = WorkspaceState & {
  onRestore: (snapshot: CloudSnapshot) => void;
  enabled?: boolean;
};

/** Fast, dependency-free fingerprint of the workspace state. */
const LARGE_CATALOGUE = 5_000;

function hashState(state: WorkspaceState): string {
  // Serialising 300k rows on every edit is far too slow. Large catalogues get
  // a shape + sampled fingerprint instead; they are also never auto-pushed.
  if (state.items.length > LARGE_CATALOGUE) {
    let hash = 0x811c9dc5;
    const feed = (text: string) => {
      for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
      }
    };
    feed(`${state.items.length}:${state.approvals.length}:${state.auditLog.length}:${state.isDemo}`);
    const step = Math.max(1, Math.floor(state.items.length / 200));
    for (let i = 0; i < state.items.length; i += step) {
      const item = state.items[i];
      feed(
        `${item.id}|${item.price ?? ""}|${item.stock ?? ""}|${item.imageUrl ?? ""}|${item.category}`
      );
    }
    return `${(hash >>> 0).toString(36)}:${state.items.length}`;
  }

  const serialized = JSON.stringify(state);
  let hash = 0x811c9dc5;
  for (let i = 0; i < serialized.length; i++) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(36)}:${serialized.length}`;
}

const EMPTY_STATE_HASH = hashState({
  items: [],
  approvals: [],
  auditLog: [],
  isDemo: false,
});

export function useCloudSync({
  items,
  approvals,
  auditLog,
  isDemo,
  onRestore,
  enabled = true,
}: Options): CloudSync {
  const configured = isSupabaseConfigured && enabled;

  const [status, setStatus] = useState<SyncStatus>(
    configured ? "connecting" : "disabled"
  );
  const [error, setError] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [revision, setRevision] = useState<number | null>(null);
  const [isPublic, setIsPublic] = useState(false);
  const [hasCloudData, setHasCloudData] = useState(false);

  const mountedRef = useRef(true);
  const configuredRef = useRef(configured);
  configuredRef.current = configured;

  const stateRef = useRef<WorkspaceState>({ items, approvals, auditLog, isDemo });
  stateRef.current = { items, approvals, auditLog, isDemo };

  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;

  const hydratedRef = useRef(false);
  const initializedRef = useRef(false);
  const localEditedRef = useRef(false);
  const lastPushedRef = useRef("");
  const inFlightRef = useRef(false);
  const pendingRef = useRef(false);
  const pendingSnapshotRef = useRef<WorkspaceState | null>(null);

  const fail = useCallback((cause: unknown) => {
    const syncError =
      cause instanceof CloudSyncError
        ? cause
        : new CloudSyncError(
            cause instanceof Error ? cause.message : "Cloud sync failed.",
            "Check your connection and retry."
          );
    if (!mountedRef.current) return;
    setError(syncError.message);
    setErrorHint(syncError.hint ?? null);
    setStatus(
      typeof navigator !== "undefined" && navigator.onLine === false
        ? "offline"
        : "error"
    );
  }, []);

  const pull = useCallback(async () => {
    if (!configuredRef.current) return;
    setStatus("connecting");
    setError(null);
    setErrorHint(null);

    try {
      const snapshot = await fetchWorkspace();
      if (!mountedRef.current) return;

      const local = stateRef.current;
      const localHasData = local.items.length > 0 || local.approvals.length > 0;

      // Never clobber edits made while the initial pull was in flight, and
      // never replace real local data with an empty cloud workspace. The
      // auto-save below will offer the local state to the cloud instead.
      if (!localEditedRef.current && (!localHasData || snapshot.hasCloudData)) {
        onRestoreRef.current(snapshot);
      }

      hydratedRef.current = true;
      lastPushedRef.current = hashState({
        items: snapshot.items,
        approvals: snapshot.approvals,
        auditLog: snapshot.auditLog,
        isDemo: snapshot.isDemo,
      });

      setRevision(snapshot.revision);
      setIsPublic(snapshot.isPublic);
      setHasCloudData(snapshot.hasCloudData);
      setLastSyncedAt(
        snapshot.updatedAt ? new Date(snapshot.updatedAt) : new Date()
      );
      setStatus("synced");
    } catch (cause) {
      fail(cause);
    }
  }, [fail]);

  const saveNowRef = useRef<
    (mode?: "auto" | "manual", snapshot?: WorkspaceState) => Promise<void>
  >(async () => {});

  const saveNow = useCallback(
    async (mode: "auto" | "manual" = "auto", override?: WorkspaceState) => {
      if (!configuredRef.current) return;
      if (inFlightRef.current) {
        pendingRef.current = true;
        pendingSnapshotRef.current = override ?? null;
        return;
      }

      inFlightRef.current = true;
      if (mode === "manual") {
        setError(null);
        setErrorHint(null);
      }
      setStatus("syncing");

      const snapshot = override ?? stateRef.current;
      const target = hashState(snapshot);

      try {
        const result = await saveWorkspace(snapshot);
        if (!mountedRef.current) return;
        lastPushedRef.current = target;
        setRevision(result.revision);
        setLastSyncedAt(new Date(result.updatedAt));
        setHasCloudData(
          snapshot.items.length > 0 ||
            snapshot.approvals.length > 0 ||
            snapshot.auditLog.length > 0
        );
        setError(null);
        setErrorHint(null);
        setStatus("synced");
      } catch (cause) {
        fail(cause);
      } finally {
        inFlightRef.current = false;
        if (pendingRef.current) {
          pendingRef.current = false;
          const queued = pendingSnapshotRef.current;
          pendingSnapshotRef.current = null;
          void saveNowRef.current("auto", queued ?? undefined);
        }
      }
    },
    [fail]
  );
  saveNowRef.current = saveNow;

  const push = useCallback(async () => {
    await saveNow("manual");
  }, [saveNow]);

  const pushSnapshot = useCallback(
    async (snapshot: WorkspaceState) => {
      await saveNow("manual", snapshot);
    },
    [saveNow]
  );

  const retry = useCallback(async () => {
    if (!hydratedRef.current) {
      await pull();
    } else {
      await saveNow("manual");
    }
  }, [pull, saveNow]);

  const dismissError = useCallback(() => {
    setError(null);
    setErrorHint(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Initial hydration: pull the shared workspace once.
  useEffect(() => {
    if (!configured || initializedRef.current) return;
    initializedRef.current = true;
    void pull();
  }, [configured, pull]);

  // Debounced auto-save: local edits are pushed after a short idle period.
  const stateHash = useMemo(
    () => hashState({ items, approvals, auditLog, isDemo }),
    [items, approvals, auditLog, isDemo]
  );

  useEffect(() => {
    if (!configured) return;

    if (!hydratedRef.current) {
      if (stateHash !== EMPTY_STATE_HASH) localEditedRef.current = true;
      return;
    }

    if (stateHash === lastPushedRef.current) return;

    // The workspace row limit cannot hold a 300k-row snapshot; large catalogues
    // stay local and the sampled hash above must not trigger a push.
    if (stateRef.current.items.length > 20_000) return;

    const timer = setTimeout(() => {
      void saveNow("auto");
    }, 1200);

    return () => clearTimeout(timer);
  }, [configured, stateHash, saveNow]);

  // Reflect browser connectivity in the status indicator.
  useEffect(() => {
    if (!configured) return;

    function update() {
      if (!mountedRef.current) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setStatus("offline");
      } else {
        setStatus((current) => (current === "offline" ? "synced" : current));
      }
    }

    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [configured]);

  return {
    configured,
    workspace: workspaceSlug,
    isPublic,
    status,
    error,
    errorHint,
    lastSyncedAt,
    revision,
    hasCloudData,
    pull,
    push,
    pushSnapshot,
    retry,
    dismissError,
  };
}
