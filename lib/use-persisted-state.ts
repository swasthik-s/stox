"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Browser-local persistence for the workspace.
 *
 * This is deliberately simple: one JSON value per key, written shortly after a
 * change, and restored once on mount. It does not replace the optional Supabase
 * sync — when Supabase is configured it still wins on a pull.
 */

export const STORAGE_KEYS = {
  items: "stox.v1.items",
  approvals: "stox.v1.approvals",
  auditLog: "stox.v1.auditLog",
  isDemo: "stox.v1.isDemo",
  role: "stox.v1.role",
  users: "stox.v1.users",
  currentUserId: "stox.v1.currentUserId",
  pricingRules: "stox.v1.pricingRules",
  catalogSettings: "stox.v1.catalogSettings",
  catalogInsights: "stox.v1.catalogInsights",
} as const;

export function usePersistedState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const hydrated = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) setValue(JSON.parse(raw) as T);
    } catch {
      // Corrupt or unavailable storage: keep the in-memory default.
    }
    hydrated.current = true;
  }, [key]);

  useEffect(() => {
    if (!hydrated.current) return;
    // Catalogues above this size cannot fit localStorage (and serialising them
    // on every edit blocks the main thread), so they stay in memory only.
    if (Array.isArray(value) && value.length > 20_000) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Quota exceeded or storage disabled: the app keeps working in memory.
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [key, value]);

  return [value, setValue] as const;
}
