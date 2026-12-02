"use client";

import { useCallback, useEffect, useState } from "react";
import { itemsRepository } from "@/lib/local-db/repositories/items";
import type { LocalItemRecord } from "@/lib/local-db/schema";
import { getGhostSyncVersion, subscribeGhostSync } from "@/lib/ghost-sync/engine";

export function useLocalItems(limit?: number): {
  items: LocalItemRecord[];
  loading: boolean;
  count: number;
  refresh: () => Promise<void>;
} {
  const [items, setItems] = useState<LocalItemRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await itemsRepository.all(limit);
      setItems(rows);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    void refresh();
    const unsub = subscribeGhostSync(() => {
      void refresh();
    });
    // Also react to Dexie changes from other tabs via storage events.
    const onStorage = () => void refresh();
    window.addEventListener("storage", onStorage);
    return () => {
      unsub();
      window.removeEventListener("storage", onStorage);
    };
  }, [refresh]);

  // Touch version to keep lint happy about unused import in some setups.
  void getGhostSyncVersion;

  return { items, loading, count: items.length, refresh };
}
