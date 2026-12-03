"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Kbd, SearchField, Separator } from "@heroui/react";
import {
  Bot,
  CheckSquare,
  FileBarChart,
  LayoutDashboard,
  Menu,
  Package,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Sparkles as SparklesIcon,
  Tag,
  WandSparkles,
} from "lucide-react";
import { AdministrationView } from "@/components/AdministrationView";
import { LoginView } from "@/components/LoginView";
import { CatalogueSkeleton } from "@/components/CatalogueSkeleton";
import { AiWorkspaceView } from "@/components/AiWorkspaceView";
import { ApprovalsView } from "@/components/ApprovalsView";
import { ItemFixerView } from "@/components/ItemFixerView";
import { ItemMasterView } from "@/components/ItemMasterView";
import { OrderCreatorView } from "@/components/OrderCreatorView";
import { OverviewView } from "@/components/OverviewView";
import { ProductDetailView } from "@/components/ProductDetailView";
import { PromotionHubView } from "@/components/PromotionHubView";
import { RepricerView } from "@/components/RepricerView";
import { ReportsView } from "@/components/ReportsView";
import { RiskAnalyserView } from "@/components/RiskAnalyserView";
import { PageHeader } from "@/components/ui";
import { SidebarNav, MobileSidebar, type NavItem } from "@/components/AppSidebar";
import { SyncStatus } from "@/components/SyncStatus";
import { ThemeToggle } from "@/components/ThemeToggle";
import { analyzeRisks, formatMoney } from "@/lib/retail-math";
import { notify } from "@/lib/notify";
import { ensureCatalogue, setCatalogueItems, useCatalogue } from "@/lib/catalogue-store";
import { clearSession, getSession, login as authLogin, validateSession, type Session } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { loadAppInfo } from "@/services/platform";
import type { AppInfo } from "@/services/contracts/app";
import { useCloudSync } from "@/lib/use-cloud-sync";
import { STORAGE_KEYS, usePersistedState } from "@/lib/use-persisted-state";
import {
  ALL_MODULES,
  ApprovalActionType,
  ApprovalRequest,
  AppUser,
  AuditEntry,
  Item,
  ItemBulkUpdate,
  ModuleName,
  UserRole,
} from "@/lib/types";

const NAV_ITEMS: NavItem[] = [
  { name: "Overview", group: "WORKSPACE", icon: LayoutDashboard },
  { name: "AI Workspace", group: "WORKSPACE", icon: Bot },
  { name: "Item Master", group: "ITEM INTELLIGENCE", icon: Package },
  { name: "Item Fixer", group: "ITEM INTELLIGENCE", icon: WandSparkles },
  { name: "Repricer", group: "PRICING INTELLIGENCE", icon: Tag },
  { name: "Risk Analyser", group: "INVENTORY INTELLIGENCE", icon: ShieldAlert },
  { name: "Order Creator", group: "PURCHASING INTELLIGENCE", icon: ShoppingCart },
  { name: "Promotion Hub", group: "PROMOTION INTELLIGENCE", icon: SparklesIcon },
  { name: "Reports", group: "GOVERNANCE", icon: FileBarChart },
  { name: "Approvals", group: "GOVERNANCE", icon: CheckSquare },
  { name: "Administration", group: "GOVERNANCE", icon: Settings },
];

const GROUPS = [
  "WORKSPACE",
  "ITEM INTELLIGENCE",
  "PRICING INTELLIGENCE",
  "INVENTORY INTELLIGENCE",
  "PURCHASING INTELLIGENCE",
  "PROMOTION INTELLIGENCE",
  "GOVERNANCE",
];

const MODULE_EYEBROW: Partial<Record<ModuleName, string>> = {
  Overview: "UNIFIED RETAIL INTELLIGENCE",
  "AI Workspace": "GROUNDED COPILOT",
  "Item Master": "CANONICAL PRODUCT DATA",
  "Item Fixer": "DATA QUALITY ENGINE",
  Repricer: "PRICING INTELLIGENCE",
  "Risk Analyser": "5-DOMAIN RISK QUEUE",
  "Order Creator": "PURCHASING INTELLIGENCE",
  "Promotion Hub": "INCREMENTAL GP SIMULATOR",
  Reports: "ANALYTICS & EXPORT",
  Approvals: "HUMAN GOVERNANCE",
  Administration: "WORKSPACE SETTINGS",
};

/** Stable empty list, so an incomplete catalogue is never pushed to the cloud. */
const NO_ITEMS: Item[] = [];

function nowTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function StoxApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [active, setActive] = useState<ModuleName>("Overview");

  // Seed a default administrator so the app is usable on first run.
  const defaultUsers: AppUser[] = [
    {
      id: "user-admin",
      name: "Administrator",
      email: "admin@al-madina.local",
      role: "Administrator",
      permissions: [...ALL_MODULES],
      active: true,
      createdAt: new Date().toISOString(),
    },
  ];

  const [users, setUsers] = usePersistedState<AppUser[]>(
    STORAGE_KEYS.users,
    defaultUsers
  );
  const [currentUserId, setCurrentUserId] = usePersistedState<string>(
    STORAGE_KEYS.currentUserId,
    defaultUsers[0].id
  );

  // Auth: if Supabase configured, require login. Otherwise use local fallback.
  useEffect(() => {
    let mounted = true;
    (async () => {
      const existing = getSession();
      if (!existing) {
        if (mounted) { setSession(null); setAuthChecked(true); }
        return;
      }
      const user = await validateSession();
      if (mounted) {
        setSession(user ? { ...existing, user } : null);
        setAuthChecked(true);
      }
    })();
    return () => { mounted = false; };
  }, []);

  async function handleLogin(username: string, password: string) {
    setAuthError(null);
    try {
      const s = await authLogin(username, password);
      setSession(s);
        } catch (e: unknown) {
      setAuthError((e as Error)?.message ?? "Login failed.");
    }
  }

    async function handleLogout() {
    await clearSession();
    setSession(null);
  }

  function handleOffline() {
    setSession({
      token: "",
      user: {
        id: "local-admin",
        username: "admin",
        email: "admin@al-madina.local",
        role: "Administrator",
        permissions: [...ALL_MODULES],
        mustChangePassword: false,
        active: true,
      },
    });
  }

  const useAuth = isSupabaseConfigured;
  const authUser = session?.user;
  const localUser = users.find((u) => u.id === currentUserId) ?? users[0] ?? defaultUsers[0];
  const effectiveRole: UserRole = useAuth ? (authUser?.role ?? "Viewer") : (localUser?.role ?? "Administrator");
    const currentRole: UserRole = effectiveRole;
  const allowedModules: ModuleName[] = useMemo(
    () =>
      useAuth
        ? authUser?.permissions && authUser.permissions.length > 0
          ? authUser.permissions
          : ["Overview"]
        : localUser?.permissions && localUser.permissions.length > 0
          ? localUser.permissions
          : ["Overview"],
    [useAuth, authUser, localUser]
  );
  const currentUser = localUser;

  const setCurrentRole = (role: UserRole) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === currentUserId ? { ...u, role } : u
      )
    );
  };
  const catalogue = useCatalogue();
  const items = catalogue.items;
  const setItems = setCatalogueItems;
  const catalogueReady = catalogue.status === "ready";
  const catalogueBlocked = catalogue.status === "blocked";
  const [search, setSearch] = useState("");
  const [dismissedRisks, setDismissedRisks] = useState<Set<string>>(new Set());
  const [approvals, setApprovals] = usePersistedState<ApprovalRequest[]>(
    STORAGE_KEYS.approvals,
    []
  );
  const [auditLog, setAuditLog] = usePersistedState<AuditEntry[]>(STORAGE_KEYS.auditLog, []);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);

  const cloud = useCloudSync({
    // The live item master is the only source of catalogue rows; the cloud
    // workspace keeps approvals and the audit trail. An incomplete catalogue
    // is never pushed, so streaming pages cannot trip the row limit.
    items: catalogue.status === "ready" ? items : NO_ITEMS,
    approvals,
    auditLog,
    isDemo: false,
    onRestore: (snapshot) => {
      setApprovals(snapshot.approvals);
      setAuditLog(snapshot.auditLog);
      setDismissedRisks(new Set());
    },
  });

  function recordAudit(
    module: ModuleName,
    action: string,
    itemName: string,
    detail: { previousValue?: string; newValue?: string; reason?: string }
  ) {
    const entry: AuditEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      module,
      userRole: currentRole,
      action,
      itemName,
      ...detail,
    };
    setAuditLog((prev) => [entry, ...prev.slice(0, 199)]);
  }

  function queueApproval(params: {
    actionType: ApprovalActionType;
    itemName: string;
    previousValue: string;
    newValue: string;
    reason: string;
    payload: ApprovalRequest["payload"];
  }) {
    const req: ApprovalRequest = {
      id: `apr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      requestedBy: currentRole,
      status: "Pending",
      ...params,
    };
    setApprovals((prev) => [req, ...prev]);
    recordAudit(active, `Submitted ${params.actionType}`, params.itemName, {
      previousValue: params.previousValue,
      newValue: params.newValue,
      reason: params.reason,
    });
    notify(`Submitted "${params.actionType}"`, {
      description: `${params.itemName} queued for approval.`,
      variant: "success",
    });
  }

  function handleApprove(id: string) {
    const req = approvals.find((a) => a.id === id);
    if (!req || req.status !== "Pending") return;
    const payload = req.payload;

    if (payload.kind === "price_update") {
      const prices = new Map(payload.updates.map((u) => [u.id, u.newPrice]));
      setItems((prev) =>
        prev.map((i) => {
          const next = prices.get(i.id);
          return next !== undefined ? { ...i, price: next } : i;
        })
      );
    } else if (payload.kind === "merge") {
      setItems((prev) => {
        const keep = prev.find((i) => i.id === payload.keepId);
        const remove = prev.find((i) => i.id === payload.removeId);
        if (!keep || !remove) return prev;

        const extraBarcodes = [...(keep.extraBarcodes ?? [])];
        for (const relation of remove.extraBarcodes ?? []) {
          if (!extraBarcodes.some((b) => b.barcode === relation.barcode)) {
            extraBarcodes.push(relation);
          }
        }

        const merged: Item = {
          ...keep,
          stock: (keep.stock ?? 0) + (remove.stock ?? 0),
          outerStock: (keep.outerStock ?? 0) + (remove.outerStock ?? 0),
          openPoQty: (keep.openPoQty ?? 0) + (remove.openPoQty ?? 0),
          extraBarcodes: extraBarcodes.length > 0 ? extraBarcodes : keep.extraBarcodes,
          imageUrl: keep.imageUrl ?? remove.imageUrl,
          imageSource: keep.imageSource ?? remove.imageSource,
          imageConfidence: keep.imageConfidence ?? remove.imageConfidence,
          activePromotion: keep.activePromotion ?? remove.activePromotion,
        };

        return prev
          .filter((i) => i.id !== payload.removeId)
          .map((i) => (i.id === payload.keepId ? merged : i));
      });
    } else if (payload.kind === "delete_item") {
      setItems((prev) => prev.filter((i) => i.id !== payload.itemId));
    } else if (payload.kind === "bundle_break") {
      const { itemId, bundlesToBreak } = payload;
      setItems((prev) =>
        prev.map((i) => {
          if (i.id !== itemId) return i;
          const conv = i.conversionFactor && i.conversionFactor > 1 ? i.conversionFactor : 1;
          return {
            ...i,
            stock: (i.stock ?? 0) + bundlesToBreak * conv,
            outerStock: Math.max(0, (i.outerStock ?? 0) - bundlesToBreak),
          };
        })
      );
    } else if (payload.kind === "stock_fix") {
      const { itemId, newStock } = payload;
      setItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, stock: newStock } : i))
      );
    } else if (payload.kind === "po_submit") {
      const ordered = new Map((payload.lines ?? []).map((line) => [line.itemId, line.qty]));
      if (ordered.size > 0) {
        setItems((prev) =>
          prev.map((i) => {
            const qty = ordered.get(i.id) ?? 0;
            return qty > 0 ? { ...i, openPoQty: (i.openPoQty ?? 0) + qty } : i;
          })
        );
      }
    } else if (payload.kind === "promo_activate") {
      const ids = new Set(payload.itemIds ?? []);
      if (ids.size > 0) {
        setItems((prev) =>
          prev.map((i) => (ids.has(i.id) ? { ...i, activePromotion: payload.campaignName } : i))
        );
      }
    }

    setApprovals((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: "Approved" } : a))
    );
    recordAudit("Approvals", `Approved ${req.actionType}`, req.itemName, {
      previousValue: req.previousValue,
      newValue: req.newValue,
      reason: req.reason,
    });
    notify(`Approved and applied: ${req.actionType}`, {
      description: req.itemName,
      variant: "success",
    });
  }

  function handleReject(id: string) {
    const req = approvals.find((a) => a.id === id);
    if (!req || req.status !== "Pending") return;
    setApprovals((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: "Rejected" } : a))
    );
    recordAudit("Approvals", `Rejected ${req.actionType}`, req.itemName, {
      previousValue: req.previousValue,
      newValue: req.newValue,
      reason: req.reason,
    });
    notify(`Rejected: ${req.actionType}`, { description: req.itemName, variant: "warning" });
  }

  const filteredNavItems = NAV_ITEMS.filter((n) => allowedModules.includes(n.name));

  // Keep the active module within the user's permitted sections.
  useEffect(() => {
    if (!allowedModules.includes(active)) {
      setActive(filteredNavItems[0]?.name ?? "Overview");
    }
  }, [allowedModules, active, filteredNavItems]);

  const deferredSearch = useDeferredValue(search);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) =>
      `${i.name} ${i.barcode} ${i.itemNumber ?? ""} ${i.brand ?? ""} ${i.category}`
        .toLowerCase()
        .includes(q)
    );
  }, [items, deferredSearch]);

  const risks = useMemo(() => analyzeRisks(items, 10), [items]);
  const pendingApprovalsCount = approvals.filter((a) => a.status === "Pending").length;

  // Product pages are addressable as #item-<id>, so browser Back returns to the list.
  useEffect(() => {
    function syncFromHash() {
      const match = /^#item-(.+)$/.exec(window.location.hash);
      setDetailId(match ? decodeURIComponent(match[1]) : null);
    }
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  function openDetail(id: string) {
    window.location.hash = `item-${encodeURIComponent(id)}`;
  }

  function closeDetail() {
    window.history.replaceState(null, "", window.location.pathname);
    setDetailId(null);
  }

  // Ctrl/Cmd+K focuses global search
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The item master is one shared live catalogue: every module reads the
  // same store, which stays fresh silently (Realtime + a 60s pull).
  useEffect(() => {
    ensureCatalogue();
    let active = true;
    void loadAppInfo()
      .then((info) => {
        if (active) setAppInfo(info);
      })
      .catch(() => {
        /* app info is decorative; never block the shell */
      });
    return () => {
      active = false;
    };
  }, []);

  const activeTitle =
    active === "Overview" ? "Unified retail intelligence platform." : active;
  const detailItem = detailId ? items.find((i) => i.id === detailId) ?? null : null;

    if (authChecked && isSupabaseConfigured && !session) {
    return (
      <LoginView
        onLogin={handleLogin}
        onOffline={handleOffline}
        error={authError}
      />
    );
  }

  if (!authChecked && isSupabaseConfigured) {
    return <div className="flex min-h-screen items-center justify-center text-muted">Loading…</div>;
  }

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-separator bg-surface p-3 lg:flex">
        <SidebarNav
          items={filteredNavItems}
          groups={GROUPS}
          active={active}
          pendingApprovalsCount={pendingApprovalsCount}
          onNavigate={setActive}
          currentRole={currentRole}
        />
        <div className="border-t border-separator px-2 pt-3">
          <ThemeToggle />
        </div>
      </aside>

      {/* Mobile sidebar */}
      <MobileSidebar
        isOpen={mobileNavOpen}
        onOpenChange={setMobileNavOpen}
        items={filteredNavItems}
        groups={GROUPS}
        active={active}
        pendingApprovalsCount={pendingApprovalsCount}
        onNavigate={setActive}
        currentRole={currentRole}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b border-separator bg-background/80 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              className="lg:hidden"
              aria-label="Open navigation"
              onPress={() => setMobileNavOpen(true)}
            >
              <Menu className="size-5" aria-hidden />
            </Button>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium text-muted">
                Al Madina · {currentUser.name}
              </p>
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold text-foreground">{active}</p>
                {pendingApprovalsCount > 0 && active !== "Approvals" && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-6 gap-1 px-2 text-[11px]"
                    onPress={() => setActive("Approvals")}
                  >
                    <CheckSquare className="size-3" aria-hidden />
                    {pendingApprovalsCount} pending
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <SearchField
              aria-label="Search item, SKU, or barcode"
              value={search}
              onChange={setSearch}
              className="hidden w-64 sm:flex md:w-80"
            >
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input
                  ref={searchRef}
                  placeholder="Search item, SKU, or barcode"
                />
                <SearchField.ClearButton />
              </SearchField.Group>
            </SearchField>
            <Kbd className="hidden md:inline-flex">
              <Kbd.Content>⌘K</Kbd.Content>
            </Kbd>
            <SyncStatus sync={cloud} onOpenSettings={() => setActive("Administration")} />
            <Separator orientation="vertical" className="hidden h-6 sm:block" />
            <div className="lg:hidden">
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1800px] flex-1 px-4 py-6 sm:px-6 xl:px-8">
          {detailItem ? (
            <ProductDetailView
              item={detailItem}
              auditLog={auditLog}
              onBack={closeDetail}
              onUpdateItem={(id, patch, reason = "Product detail edit") => {
                const target = items.find((i) => i.id === id);
                setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
                if (target) {
                  recordAudit("Item Master", "Update Item", target.name, { reason });
                }
              }}
              onRequestPriceChange={(item, newPrice) =>
                queueApproval({
                  actionType: "Selling Price Change",
                  itemName: item.name,
                  previousValue: formatMoney(item.price),
                  newValue: formatMoney(newPrice),
                  reason: `Accepted Repricer recommendation for ${item.category || "uncategorised"}`,
                  payload: { kind: "price_update", updates: [{ id: item.id, newPrice }] },
                })
              }
            />
          ) : (
            <>
          <PageHeader
            eyebrow={MODULE_EYEBROW[active]}
            title={activeTitle}
            description={
              active === "Overview"
                ? "Canonical item master powering pricing, risk detection, replenishment, promotions, and human-approved governance."
                : undefined
            }
          />

          {!catalogueReady && active !== "Administration" ? (
            catalogueBlocked ? (
              <Card className="border-danger/20 bg-danger-soft/40">
                <Card.Header>
                  <div>
                    <Card.Title render={(props) => <h2 {...props} />}>
                      Catalogue sync blocked
                    </Card.Title>
                    <Card.Description>
                      {catalogue.error ?? "The item master could not be loaded."}
                    </Card.Description>
                  </div>
                </Card.Header>
              </Card>
            ) : (
              <CatalogueSkeleton />
            )
          ) : (
            <>
          {active === "Overview" && (
            <OverviewView
              items={items}
              risks={risks}
              approvals={approvals}
              onNavigate={setActive}
            />
          )}

          {active === "AI Workspace" && (
            <AiWorkspaceView items={items} onNavigate={setActive} />
          )}

          {active === "Item Master" && (
            <ItemMasterView
              items={items}
              filtered={filtered}
              onOpenItem={openDetail}
              onApplyImages={(updates) => {
                const byId = new Map(updates.map((update) => [update.id, update.patch]));
                setItems((prev) =>
                  prev.map((item) =>
                    byId.has(item.id)
                      ? { ...item, ...(byId.get(item.id) as Partial<Item>) }
                      : item
                  )
                );
                if (updates.length > 0) {
                  const names = updates
                    .map((update) => items.find((i) => i.id === update.id)?.name)
                    .filter(Boolean)
                    .slice(0, 3)
                    .join(", ");
                  recordAudit(
                    "Item Master",
                    "Product image",
                    names || `${updates.length} items`,
                    {
                      reason: updates[0]?.reason ?? "Bulk image fetch",
                      newValue: `${updates.length} image${updates.length === 1 ? "" : "s"} attached`,
                    }
                  );
                }
              }}
              onBulkUpdate={(updates: ItemBulkUpdate[], reason) => {
                if (updates.length === 0) return;
                const byId = new Map(updates.map((update) => [update.id, update.patch]));
                setItems((prev) => {
                  let changed = false;
                  const next = prev.map((item) => {
                    const patch = byId.get(item.id);
                    if (!patch) return item;
                    changed = true;
                    return { ...item, ...patch };
                  });
                  return changed ? next : prev;
                });
                recordAudit("Item Master", "Batch update", `${updates.length.toLocaleString()} SKUs`, {
                  reason,
                  newValue: `${updates.length.toLocaleString()} rows changed`,
                });
                notify(`Batch updated ${updates.length.toLocaleString()} SKUs`, {
                  description: reason,
                  variant: "success",
                });
              }}
              onAddItem={(newItem) => {
                const created: Item = {
                  ...newItem,
                  id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                };
                setItems((prev) => [created, ...prev]);
                recordAudit("Item Master", "Add Item", created.name, {
                  newValue: created.barcode,
                });
                notify("Item added", { description: created.name, variant: "success" });
              }}
              onUpdateItem={(id, patch, reason = "Inline edit") => {
                const target = items.find((i) => i.id === id);
                setItems((prev) =>
                  prev.map((i) => (i.id === id ? { ...i, ...patch } : i))
                );
                if (target) {
                  recordAudit("Item Master", "Update Item", target.name, { reason });
                }
              }}
            />
          )}

          {active === "Item Fixer" && (
            <ItemFixerView
              items={items}
              onUpdateItem={(id, patch, reason = "Item Fixer edit") => {
                const target = items.find((i) => i.id === id);
                setItems((prev) =>
                  prev.map((i) => (i.id === id ? { ...i, ...patch } : i))
                );
                if (target) {
                  recordAudit("Item Fixer", "Fix Item", target.name, { reason });
                }
              }}
              onRequestDelete={(item) =>
                queueApproval({
                  actionType: "Item Deletion",
                  itemName: item.name,
                  previousValue: `${item.stock ?? 0} ${item.baseUnit ?? "PCS"} · barcode ${item.barcode}`,
                  newValue: "Removed from the item master",
                  reason: "Duplicate / obsolete SKU removal after review",
                  payload: { kind: "delete_item", itemId: item.id },
                })
              }
              onRequestMerge={(keep, remove) =>
                queueApproval({
                  actionType: "Product Merge",
                  itemName: `${keep.name} ⇐ ${remove.name}`,
                  previousValue: `2 SKUs (Stock ${keep.stock ?? 0} + ${remove.stock ?? 0})`,
                  newValue: `1 Canonical SKU (Stock ${(keep.stock ?? 0) + (remove.stock ?? 0)})`,
                  reason: `Duplicate barcode ${keep.barcode}`,
                  payload: { kind: "merge", keepId: keep.id, removeId: remove.id },
                })
              }
              onRequestBundleBreak={(item, bundlesToBreak) => {
                const conv =
                  item.conversionFactor && item.conversionFactor > 1
                    ? item.conversionFactor
                    : 1;
                queueApproval({
                  actionType: "Bundle Break",
                  itemName: item.name,
                  previousValue: `${item.stock ?? 0} PCS / ${item.outerStock ?? 0} OUTER`,
                  newValue: `${(item.stock ?? 0) + bundlesToBreak * conv} PCS / ${(item.outerStock ?? 0) - bundlesToBreak} OUTER`,
                  reason: `Break ${bundlesToBreak} outer(s) to resolve negative PCS stock`,
                  payload: { kind: "bundle_break", itemId: item.id, bundlesToBreak },
                });
              }}
              onRequestStockFix={(item, newStock) =>
                queueApproval({
                  actionType: "Stock Correction",
                  itemName: item.name,
                  previousValue: `${item.stock ?? 0} ${item.baseUnit ?? "PCS"}`,
                  newValue: `${newStock} ${item.baseUnit ?? "PCS"}`,
                  reason: "Reset negative stock balance to zero",
                  payload: { kind: "stock_fix", itemId: item.id, newStock },
                })
              }
            />
          )}

          {active === "Repricer" && (
            <RepricerView
              items={filtered}
              onSubmitPriceApproval={(updates, reason) =>
                queueApproval({
                  actionType: "Selling Price Change",
                  itemName: `${updates.length} product(s)`,
                  previousValue: "Current catalog prices",
                  newValue: `${updates.length} repriced items`,
                  reason,
                  payload: { kind: "price_update", updates },
                })
              }
            />
          )}

          {active === "Risk Analyser" && (
            <RiskAnalyserView
              risks={risks}
              dismissedIds={dismissedRisks}
              onDismiss={(id) =>
                setDismissedRisks((prev) => new Set(prev).add(id))
              }
              onNavigate={setActive}
            />
          )}

          {active === "Order Creator" && (
            <OrderCreatorView
              items={filtered}
              onUpdateItem={(id, patch, reason = "Order Creator edit") => {
                const target = items.find((i) => i.id === id);
                setItems((prev) =>
                  prev.map((i) => (i.id === id ? { ...i, ...patch } : i))
                );
                if (target) {
                  recordAudit("Order Creator", "Update Demand/Pack", target.name, {
                    reason,
                  });
                }
              }}
              onSubmitPoApproval={(supplier, totalUnits, totalCost, lines) =>
                queueApproval({
                  actionType: "Purchase Order",
                  itemName: supplier,
                  previousValue: "Draft PO",
                  newValue: `${totalUnits} units (AED ${totalCost.toFixed(2)})`,
                  reason: "Replenishment order submission",
                  payload: { kind: "po_submit", supplier, totalUnits, totalCost, lines },
                })
              }
            />
          )}

          {active === "Promotion Hub" && (
            <PromotionHubView
              items={filtered}
              onSubmitPromoApproval={(campaignName, itemCount, itemIds) =>
                queueApproval({
                  actionType: "Promotion Activation",
                  itemName: campaignName,
                  previousValue: "Draft Campaign",
                  newValue: `Active (${itemCount} items)`,
                  reason: "Promotion campaign activation",
                  payload: { kind: "promo_activate", campaignName, itemCount, itemIds },
                })
              }
            />
          )}

          {active === "Reports" && (
            <ReportsView
              items={items}
              risks={risks}
              approvals={approvals}
              auditLog={auditLog}
            />
          )}

          {active === "Approvals" && (
            <ApprovalsView
              approvals={approvals}
              currentRole={currentRole}
              auditLog={auditLog}
              onApprove={handleApprove}
              onReject={handleReject}
            />
          )}

          {active === "Administration" && (
                        <AdministrationView
              currentRole={currentRole}
              currentUser={
                isSupabaseConfigured && session?.user
                  ? (session.user as unknown as AppUser)
                  : currentUser
              }
              sync={cloud}
              adminToken={isSupabaseConfigured ? session?.token : undefined}
              onLogout={isSupabaseConfigured ? handleLogout : undefined}
              onChangeRole={setCurrentRole}
              users={users}
              onSwitchUser={setCurrentUserId}
              onAddUser={(user) => setUsers((prev) => [...prev, user])}
              onUpdateUser={(id, patch) =>
                setUsers((prev) =>
                  prev.map((u) => (u.id === id ? { ...u, ...patch } : u))
                )
              }
              onDeleteUser={(id) =>
                setUsers((prev) => prev.filter((u) => u.id !== id))
              }
            />
          )}

            </>
          )}
            </>
          )}

          <footer className="mt-10 flex flex-col gap-1 border-t border-separator pt-5 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-end">
            {appInfo?.platform === "desktop" && (
              <span className="nums">
                {appInfo.name} Desktop {appInfo.version} · {appInfo.os}/{appInfo.arch}
              </span>
            )}
            <span className="nums">
              No direct live iTrade writes · {catalogueReady ? items.length.toLocaleString() : "—"} items ·{" "}
              {pendingApprovalsCount} pending approvals
            </span>
          </footer>
        </main>
      </div>

    </div>
  );
}


