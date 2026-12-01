import type { ApprovalRequest, AuditEntry, Item } from "@/lib/types";
import { getSupabase, isSupabaseConfigured, workspaceSlug } from "./client";

export type WorkspaceState = {
  items: Item[];
  approvals: ApprovalRequest[];
  auditLog: AuditEntry[];
  isDemo: boolean;
};

export type CloudSnapshot = WorkspaceState & {
  slug: string;
  isPublic: boolean;
  revision: number;
  updatedAt: string | null;
  hasCloudData: boolean;
};

export type SaveResult = {
  revision: number;
  updatedAt: string;
};

type PostgrestLikeError = {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
};

export class CloudSyncError extends Error {
  readonly hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = "CloudSyncError";
    this.hint = hint;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readPayloads<T>(rows: unknown, requiredKeys: string[]): T[] {
  if (!Array.isArray(rows)) return [];
  const out: T[] = [];
  for (const row of rows) {
    if (!isRecord(row) || !isRecord(row.data)) continue;
    const payload = row.data;
    if (requiredKeys.every((key) => typeof payload[key] === "string")) {
      out.push(payload as unknown as T);
    }
  }
  return out;
}

function toCloudError(label: string, error: PostgrestLikeError): CloudSyncError {
  const message = error.message ?? "Unknown Supabase error";
  const lower = message.toLowerCase();

  if (
    error.code === "PGRST205" ||
    lower.includes("schema cache") ||
    lower.includes("does not exist")
  ) {
    return new CloudSyncError(
      `${label}: the cloud tables are missing.`,
      "Open the Supabase SQL editor, run supabase/migrations/202611300003_workspace_sync.sql, then retry."
    );
  }

  if (
    error.code === "42501" ||
    lower.includes("row-level security") ||
    lower.includes("permission denied")
  ) {
    return new CloudSyncError(
      `${label}: the database rejected the publishable key.`,
      "Check the key, confirm the workspace is public, and make sure the sync migration was applied."
    );
  }

  return new CloudSyncError(`${label}: ${message}`, error.hint ?? undefined);
}

function ensureClient() {
  const supabase = getSupabase();
  if (!supabase) {
    throw new CloudSyncError(
      "Supabase is not configured.",
      "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local, then restart the dev server."
    );
  }
  return supabase;
}

/**
 * Pull the shared workspace. Returns an empty snapshot when the workspace
 * exists but has no rows yet.
 */
export async function fetchWorkspace(
  slug: string = workspaceSlug
): Promise<CloudSnapshot> {
  if (!isSupabaseConfigured) {
    throw new CloudSyncError(
      "Supabase is not configured.",
      "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local, then restart the dev server."
    );
  }

  const supabase = ensureClient();

  const [workspaceRes, itemsRes, approvalsRes, auditRes] = await Promise.all([
    supabase
      .from("stox_workspaces")
      .select("slug,name,is_public,is_demo,revision,updated_at")
      .eq("slug", slug)
      .maybeSingle(),
    supabase.from("stox_items").select("data").eq("workspace_slug", slug),
    supabase
      .from("stox_approvals")
      .select("data")
      .eq("workspace_slug", slug)
      .order("created_at", { ascending: false }),
    supabase
      .from("stox_audit_events")
      .select("data")
      .eq("workspace_slug", slug)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (workspaceRes.error) {
    throw toCloudError("Could not read the workspace", workspaceRes.error);
  }
  if (!workspaceRes.data) {
    throw new CloudSyncError(
      `Workspace "${slug}" was not found.`,
      "Run the sync migration to seed the workspace, or set NEXT_PUBLIC_STOX_WORKSPACE to an existing slug."
    );
  }
  if (itemsRes.error) throw toCloudError("Could not read items", itemsRes.error);
  if (approvalsRes.error) {
    throw toCloudError("Could not read approvals", approvalsRes.error);
  }
  if (auditRes.error) {
    throw toCloudError("Could not read the audit trail", auditRes.error);
  }

  const items = readPayloads<Item>(itemsRes.data, ["id", "name", "barcode"]);
  const approvals = readPayloads<ApprovalRequest>(approvalsRes.data, ["id"]);
  const auditLog = readPayloads<AuditEntry>(auditRes.data, ["id"]);

  return {
    slug: workspaceRes.data.slug as string,
    isPublic: Boolean(workspaceRes.data.is_public),
    isDemo: Boolean(workspaceRes.data.is_demo),
    revision: Number(workspaceRes.data.revision ?? 0),
    updatedAt: (workspaceRes.data.updated_at as string | null) ?? null,
    items,
    approvals,
    auditLog,
    hasCloudData: items.length > 0 || approvals.length > 0 || auditLog.length > 0,
  };
}

/**
 * Replace the workspace contents with the supplied snapshot.
 *
 * The database function runs in one transaction: rows removed from the local
 * state are deleted, existing rows are upserted, and new audit events are
 * appended. This keeps the browser and cloud from drifting.
 */
export async function saveWorkspace(
  state: WorkspaceState,
  slug: string = workspaceSlug
): Promise<SaveResult> {
  const supabase = ensureClient();

  const { data, error } = await supabase.rpc("stox_save_workspace", {
    p_slug: slug,
    p_items: state.items,
    p_approvals: state.approvals,
    p_audit: state.auditLog,
    p_is_demo: state.isDemo,
  });

  if (error) throw toCloudError("Could not save the workspace", error);

  const result = isRecord(data) ? data : {};
  return {
    revision: Number(result.revision ?? 0),
    updatedAt:
      typeof result.updatedAt === "string"
        ? result.updatedAt
        : new Date().toISOString(),
  };
}
