import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import type { AppUser, ModuleName, UserRole } from "@/lib/types";

export type AuthUser = {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  permissions: ModuleName[];
  mustChangePassword: boolean;
  active: boolean;
};

export type Session = {
  token: string;
  user: AuthUser;
  expiresAt?: string;
};

const SESSION_KEY = "stox.v1.session";

function readSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
}

function writeSession(session: Session | null) {
  if (typeof window === "undefined") return;
  try {
    if (session) window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function getSession(): Session | null {
  return readSession();
}

export function clearSession() {
  writeSession(null);
}

function mapUser(u: unknown): AuthUser {
  const r = (u ?? {}) as Record<string, unknown>;
  return {
    id: String(r.id ?? ""),
    username: String(r.username ?? ""),
    email: String(r.email ?? ""),
    role: (r.role as UserRole) ?? "Viewer",
    permissions: Array.isArray(r.permissions) ? (r.permissions as ModuleName[]) : [],
    mustChangePassword: Boolean(r.mustChangePassword ?? r.must_change_password),
    active: r.active !== false,
  };
}

/**
 * Turns a PostgREST/database failure into something a person can act on.
 * Postgres error codes are stable, so they drive the message; the raw text is
 * only used when nothing more specific applies.
 */
function describeAuthFailure(error: { code?: string; message?: string } | null): string {
  const code = error?.code ?? "";
  const message = (error?.message ?? "").trim();

  if (code === "28P01" || code === "28000" || /invalid credentials/i.test(message)) {
    return "That username and password combination is not recognised.";
  }
  if (code === "PGRST202" || code === "42883" || code === "42P01") {
    return "The STOX sign-in service is not installed on this database yet. Run the setup SQL, then try again.";
  }
  if (code === "53300" || code === "57P01" || code === "08006" || /failed to fetch|networkerror|load failed/i.test(message)) {
    return "Could not reach the STOX database. Check your connection and try again.";
  }
  if (code === "42501") {
    return "This workspace account is not allowed to sign in. Ask an administrator to check it.";
  }
  if (message && !/^\{/.test(message)) return message;
  return "Sign-in failed. Please try again.";
}

export async function login(username: string, password: string): Promise<Session> {
  const supabase = getSupabase();
  if (!supabase || !isSupabaseConfigured) {
    throw new Error("Supabase is not configured.");
  }
  let result: Awaited<ReturnType<typeof supabase.rpc>>;
  try {
    result = await supabase.rpc("stox_authenticate", {
      p_username: username,
      p_password: password,
    });
  } catch (thrown) {
    throw new Error(
      thrown instanceof Error && thrown.message.trim()
        ? describeAuthFailure({ message: thrown.message })
        : "Could not reach the STOX database. Check your connection and try again."
    );
  }
  const { data, error } = result;
  if (error) throw new Error(describeAuthFailure(error));
  if (!data) throw new Error("Sign-in failed. Please try again.");
  const d = (data ?? {}) as Record<string, unknown>;
  const session: Session = {
    token: String(d.token ?? ""),
    expiresAt: d.expiresAt ? String(d.expiresAt) : undefined,
    user: mapUser(d.user),
  };
  writeSession(session);
  return session;
}

export async function logout(): Promise<void> {
  const session = readSession();
  const supabase = getSupabase();
  if (supabase && session) {
    try {
      await supabase.rpc("stox_logout", { p_token: session.token });
    } catch {
      // ignore
    }
  }
  writeSession(null);
}

export async function validateSession(): Promise<AuthUser | null> {
  const session = readSession();
  if (!session) return null;
  const supabase = getSupabase();
  if (!supabase || !isSupabaseConfigured) return session.user;
  const { data, error } = await supabase.rpc("stox_session_user", {
    p_token: session.token,
  });
  if (error || !data) {
    writeSession(null);
    return null;
  }
  const user = mapUser(data);
  writeSession({ ...session, user });
  return user;
}

export async function listUsers(token: string): Promise<AppUser[]> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.rpc("stox_list_users", {
    p_admin_token: token,
  });
  if (error) throw new Error(error.message ?? "Could not list users.");
  const rows = Array.isArray(data) ? data : [];
  return rows.map((r: unknown) => {
    const x = (r ?? {}) as Record<string, unknown>;
    return {
    id: String(x.id ?? ""),
    name: String(x.username ?? ""),
    email: String(x.email ?? ""),
    role: (x.role as UserRole) ?? "Viewer",
    permissions: Array.isArray(x.permissions) ? (x.permissions as ModuleName[]) : [],
    active: x.active !== false,
    createdAt: x.createdAt ? String(x.createdAt) : new Date().toISOString(),
  };
  });
}

export async function createUser(
  token: string,
  username: string,
  email: string,
  role: UserRole,
  permissions: ModuleName[]
): Promise<{ user: AppUser; tempPassword: string }> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.rpc("stox_create_user", {
    p_admin_token: token,
    p_username: username,
    p_email: email,
    p_role: role,
    p_permissions: permissions,
  });
  if (error) throw new Error(error.message ?? "Could not create user.");
  const u = (data?.user ?? {}) as Record<string, unknown>;
  return {
    user: {
      id: String(u.id ?? ""),
      name: String(u.username ?? ""),
      email: String(u.email ?? ""),
      role: (u.role as UserRole) ?? "Viewer",
      permissions: Array.isArray(u.permissions) ? (u.permissions as ModuleName[]) : [],
      active: u.active !== false,
      createdAt: u.createdAt ? String(u.createdAt) : new Date().toISOString(),
    },
    tempPassword: String(data.tempPassword),
  };
}

export async function updateUser(
  token: string,
  userId: string,
  patch: { role?: UserRole; permissions?: ModuleName[]; active?: boolean }
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.rpc("stox_update_user", {
    p_admin_token: token,
    p_user_id: userId,
    p_role: patch.role ?? null,
    p_permissions: patch.permissions ?? null,
    p_active: patch.active ?? null,
  });
  if (error) throw new Error(error.message ?? "Could not update user.");
}

export async function deleteUser(token: string, userId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.rpc("stox_delete_user", {
    p_admin_token: token,
    p_user_id: userId,
  });
  if (error) throw new Error(error.message ?? "Could not delete user.");
}

export async function resetUserPassword(
  token: string,
  userId: string
): Promise<{ tempPassword: string }> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase.rpc("stox_reset_password", {
    p_admin_token: token,
    p_user_id: userId,
  });
  if (error) throw new Error(error.message ?? "Could not reset password.");
  const d = (data ?? {}) as Record<string, unknown>;
  return { tempPassword: String(d.tempPassword ?? "") };
}

export async function changePassword(
  token: string,
  oldPassword: string,
  newPassword: string
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.rpc("stox_change_password", {
    p_token: token,
    p_old_password: oldPassword,
    p_new_password: newPassword,
  });
  if (error) throw new Error(error.message ?? "Could not change password.");
}
