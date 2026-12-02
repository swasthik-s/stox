"use client";

import { useEffect, useState } from "react";
import { ghostSync, subscribeGhostSync } from "@/lib/ghost-sync/engine";
import type { SyncDataset } from "@/lib/local-db/schema";

export function useDatasetReady(dataset: SyncDataset): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const r = await ghostSync.isDatasetReady(dataset);
      if (!cancelled) setReady(r);
    };
    void check();
    const unsub = subscribeGhostSync(() => void check());
    return () => {
      cancelled = true;
      unsub();
    };
  }, [dataset]);

  return ready;
}
