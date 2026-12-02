"use client";

import { useEffect, useState } from "react";
import { Button, Card, Chip, Input, Label, ListBox, Select, Table } from "@heroui/react";
import { Shield, Users, Plus, Trash2, KeyRound, LogOut } from "lucide-react";
import { ALL_MODULES, AppUser, ModuleName, UserRole } from "@/lib/types";
import { PanelCard } from "@/components/ui";
import { CloudSyncPanel } from "@/components/CloudSyncPanel";
import type { CloudSync } from "@/lib/use-cloud-sync";
import {
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  resetUserPassword,
  changePassword,
  type AuthUser,
} from "@/lib/auth";

type Props = {
  currentRole: UserRole;
  currentUser: AppUser | AuthUser;
  // Local (non-auth) mode props
  users?: AppUser[];
  sync: CloudSync;
  onChangeRole?: (role: UserRole) => void;
  onSwitchUser?: (id: string) => void;
  onAddUser?: (user: AppUser) => void;
  onUpdateUser?: (id: string, patch: Partial<AppUser>) => void;
  onDeleteUser?: (id: string) => void;
  // Auth mode
  adminToken?: string;
  onLogout?: () => void;
};

const ROLES: UserRole[] = [
  "Administrator",
  "Management",
  "Pricing Manager",
  "Purchasing Staff",
  "Inventory Staff",
  "Viewer",
];

const RBAC_ROWS: [string, string][] = [
  ["Administrator / Management", "Full access + approve all financial & catalog actions"],
  ["Pricing Manager", "Manage repricer rules + approve price changes"],
  ["Purchasing Staff", "Create PO drafts & submit for approval"],
  ["Inventory Staff", "Investigate risks, propose merges & bundle breaks"],
  ["Viewer", "Read-only access across modules"],
];

const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, ModuleName[]> = {
  Administrator: [...ALL_MODULES],
  Management: [...ALL_MODULES],
  "Pricing Manager": ["Overview", "AI Workspace", "Item Master", "Item Fixer", "Repricer", "Risk Analyser", "Reports", "Approvals"],
  "Purchasing Staff": ["Overview", "Item Master", "Order Creator", "Reports"],
  "Inventory Staff": ["Overview", "Item Master", "Item Fixer", "Risk Analyser", "Reports"],
  Viewer: ["Overview", "Reports"],
};

function makeId() {
  return `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function isAuthUser(u: unknown): u is AuthUser {
  return typeof u === "object" && u !== null && "username" in (u as object) && typeof (u as { username?: unknown }).username === "string";
}

export function AdministrationView({
  currentRole,
  currentUser,
  users: localUsersProp,
  sync,
  onChangeRole,
  onSwitchUser,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  adminToken,
  onLogout,
}: Props) {
  const authMode = Boolean(adminToken);
  const isAdmin = currentRole === "Administrator";

  // Local mode state
  const [localUsers, setLocalUsers] = useState<AppUser[]>(localUsersProp ?? []);
  useEffect(() => { if (localUsersProp) setLocalUsers(localUsersProp); }, [localUsersProp]);

  // Auth mode state
  const [authUsers, setAuthUsers] = useState<AppUser[]>([]);
  const [authLoading, setAuthLoading] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [tempUser, setTempUser] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("Viewer");

  // Change password state
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  const users: AppUser[] = authMode ? authUsers : localUsers;

  async function loadAuthUsers() {
    if (!adminToken) return;
    setAuthLoading(true);
    setAuthErr(null);
    try {
      const list = await listUsers(adminToken);
      setAuthUsers(list);
      if (list.length > 0 && !selectedUserId) setSelectedUserId(list[0].id);
    } catch (e: unknown) {
      setAuthErr((e as Error)?.message ?? "Could not load users.");
    } finally {
      setAuthLoading(false);
    }
  }

  useEffect(() => {
    if (authMode) loadAuthUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authMode, adminToken]);

  const selected = users.find((u) => u.id === selectedUserId) ?? users[0];

  // Local handlers
  function handleAddLocal() {
    if (!newName.trim() || !newEmail.trim()) return;
    const user: AppUser = {
      id: makeId(),
      name: newName.trim(),
      email: newEmail.trim(),
      role: newRole,
      permissions: [...ROLE_DEFAULT_PERMISSIONS[newRole]],
      active: true,
      createdAt: new Date().toISOString(),
    };
    onAddUser?.(user);
    setLocalUsers((prev) => [...prev, user]);
    setNewName("");
    setNewEmail("");
    setSelectedUserId(user.id);
  }

  function toggleLocalPermission(userId: string, module: ModuleName, checked: boolean) {
    const user = localUsers.find((u) => u.id === userId);
    if (!user) return;
    const next = checked
      ? Array.from(new Set([...user.permissions, module]))
      : user.permissions.filter((m) => m !== module);
    const perms = (next.length > 0 ? next : ["Overview"]) as ModuleName[];
    onUpdateUser?.(userId, { permissions: perms });
    setLocalUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, permissions: perms } : u)));
  }

  // Auth handlers
  async function handleAddAuth() {
    if (!adminToken || !newName.trim() || !newEmail.trim()) return;
    setAuthErr(null);
    setTempPassword(null);
    try {
      const res = await createUser(adminToken, newName.trim(), newEmail.trim(), newRole, [...ROLE_DEFAULT_PERMISSIONS[newRole]]);
      setAuthUsers((prev) => [...prev, res.user]);
      setTempPassword(res.tempPassword);
      setTempUser(res.user.name);
      setNewName("");
      setNewEmail("");
      setSelectedUserId(res.user.id);
    } catch (e: unknown) {
      setAuthErr((e as Error)?.message ?? "Could not create user.");
    }
  }

  async function handleToggleAuthPermission(userId: string, module: ModuleName, checked: boolean) {
    if (!adminToken) return;
    const user = authUsers.find((u) => u.id === userId);
    if (!user) return;
    const next = checked
      ? Array.from(new Set([...user.permissions, module]))
      : user.permissions.filter((m) => m !== module);
    const perms = (next.length > 0 ? next : ["Overview"]) as ModuleName[];
    try {
      await updateUser(adminToken, userId, { permissions: perms });
      setAuthUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, permissions: perms } : u)));
    } catch (e: unknown) {
      setAuthErr((e as Error)?.message ?? "Could not update permissions.");
    }
  }

  async function handleRoleChangeAuth(userId: string, role: UserRole) {
    if (!adminToken) return;
    try {
      await updateUser(adminToken, userId, { role });
      setAuthUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)));
    } catch (e: unknown) {
      setAuthErr((e as Error)?.message ?? "Could not update role.");
    }
  }

  async function handleDeleteAuth(userId: string) {
    if (!adminToken) return;
    try {
      await deleteUser(adminToken, userId);
      setAuthUsers((prev) => prev.filter((u) => u.id !== userId));
      if (selectedUserId === userId) setSelectedUserId("");
    } catch (e: unknown) {
      setAuthErr((e as Error)?.message ?? "Could not delete user.");
    }
  }

  async function handleResetPassword(userId: string) {
    if (!adminToken) return;
    setTempPassword(null);
    try {
      const res = await resetUserPassword(adminToken, userId);
      setTempPassword(res.tempPassword);
      const u = authUsers.find((x) => x.id === userId);
      setTempUser(u?.name ?? userId);
    } catch (e: unknown) {
      setAuthErr((e as Error)?.message ?? "Could not reset password.");
    }
  }

  async function handleChangePassword() {
    if (!adminToken) return;
    // Self password change uses the logged-in session token.
    // Need session token; passed via adminToken? No. We'll use a separate prop? 
    // For self password change we need the user's session token. In auth mode, the
    // adminToken is the admin's session; a normal user has their own session in
    // localStorage. Use getSession().
    const { getSession } = await import("@/lib/auth");
    const session = getSession();
    if (!session) { setPwMsg("Not signed in."); return; }
    setPwMsg(null);
    try {
      await changePassword(session.token, oldPw, newPw);
      setPwMsg("Password changed.");
      setOldPw("");
      setNewPw("");
    } catch (e: unknown) {
      setPwMsg((e as Error)?.message ?? "Could not change password.");
    }
  }

  // selected user is derived below as `selected`

  return (
    <div className="flex flex-col gap-5">
      <PanelCard
        title="Role-Based Access Control (RBAC)"
        description="Permission model for the workspace. Administrators manage users and section access."
        actions={<Shield className="size-4 text-muted" aria-hidden />}
      >
        <Card variant="secondary" className="p-3">
          <div className="flex flex-col divide-y divide-separator">
            {RBAC_ROWS.map(([role, desc]) => (
              <div key={role} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-foreground">{role}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{desc}</p>
                </div>
                <Chip size="sm" variant="soft" color={role.startsWith("Viewer") ? "default" : "accent"}>
                  {role.split(" /")[0]}
                </Chip>
              </div>
            ))}
          </div>
        </Card>
      </PanelCard>

      {isAdmin && (
        <PanelCard
          title="Users & Permissions"
          description="Central management of users. Administrators create accounts; first (temporary) password is shown once and should be emailed to the user."
          actions={<Users className="size-4 text-muted" aria-hidden />}
        >
          {authErr && <p className="mb-3 text-sm text-danger">{authErr}</p>}

          {tempPassword && (
            <Card variant="secondary" className="mb-4 p-3">
              <p className="text-[12px] font-semibold text-foreground">Temporary password (shown once)</p>
              <p className="mt-1 font-mono text-sm text-foreground">{tempPassword}</p>
              <p className="mt-1 text-[11px] text-muted">
                User: {tempUser}. Send this to the user by email; they must change it on first login.
                {tempUser && (
                  <a
                    className="ml-2 underline"
                    href={`mailto:?subject=STOX%20account%20credentials&body=Username:%20${encodeURIComponent(tempUser)}%0APassword:%20${encodeURIComponent(tempPassword)}`}
                  >
                    Email credentials
                  </a>
                )}
              </p>
            </Card>
          )}

          {authMode && authLoading && <p className="text-sm text-muted">Loading users…</p>}

          {/* Add user */}
          <Card variant="secondary" className="mb-4 p-3">
            <p className="mb-2 text-[12px] font-semibold text-foreground">Add user</p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[160px] flex-1">
                <Label>Username</Label>
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="username" />
              </div>
              <div className="min-w-[200px] flex-1">
                <Label>Email</Label>
                <Input value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="user@company.com" />
              </div>
              <div className="w-44">
                <Select aria-label="Role" value={newRole} onChange={(k) => setNewRole((k as UserRole) ?? "Viewer")}>
                  <Label>Role</Label>
                  <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      {ROLES.map((r) => (
                        <ListBox.Item key={r} id={r} textValue={r}>{r}<ListBox.ItemIndicator /></ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>
              </div>
              <Button
                onPress={authMode ? handleAddAuth : handleAddLocal}
                isDisabled={!newName.trim() || !newEmail.trim()}
              >
                <Plus className="size-4" aria-hidden /> Add
              </Button>
            </div>
          </Card>

          {/* User list */}
          <div className="overflow-x-auto">
            <Table>
              <Table.ScrollContainer>
                <Table.Content aria-label="Users" className="min-w-[700px]">
                  <Table.Header>
                    <Table.Column>USER</Table.Column>
                    <Table.Column>ROLE</Table.Column>
                    <Table.Column>STATUS</Table.Column>
                    <Table.Column>SECTIONS</Table.Column>
                    <Table.Column>ACTIONS</Table.Column>
                  </Table.Header>
                  <Table.Body>
                    {users.map((u) => (
                      <Table.Row key={u.id} id={u.id}>
                        <Table.Cell>
                          <div className="flex flex-col">
                            <span className="font-semibold text-foreground">{u.name}</span>
                            <span className="text-[11px] text-muted">{u.email}</span>
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          <Select
                            aria-label={`Role for ${u.name}`}
                            value={u.role}
                            onChange={(k) => {
                              const r = (k as UserRole) ?? u.role;
                              if (authMode) handleRoleChangeAuth(u.id, r);
                              else {
                                onUpdateUser?.(u.id, { role: r });
                                setLocalUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, role: r } : x)));
                              }
                            }}
                          >
                            <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
                            <Select.Popover>
                              <ListBox>
                                {ROLES.map((r) => (
                                  <ListBox.Item key={r} id={r} textValue={r}>{r}<ListBox.ItemIndicator /></ListBox.Item>
                                ))}
                              </ListBox>
                            </Select.Popover>
                          </Select>
                        </Table.Cell>
                        <Table.Cell>
                          <Chip size="sm" variant="soft" color={u.active ? "success" : "default"}>
                            {u.active ? "Active" : "Disabled"}
                          </Chip>
                        </Table.Cell>
                        <Table.Cell className="text-xs text-muted">
                          {u.permissions.length} / {ALL_MODULES.length}
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex items-center gap-1.5">
                            <Button size="sm" variant="secondary" onPress={() => setSelectedUserId(u.id)}>
                              Permissions
                            </Button>
                            {authMode && (
                              <Button size="sm" variant="ghost" onPress={() => handleResetPassword(u.id)}>
                                <KeyRound className="size-3.5" aria-hidden />
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="danger-soft"
                              isDisabled={authMode ? u.name === (isAuthUser(currentUser) ? currentUser.username : "") : u.id === (currentUser as { id?: string })?.id}
                              onPress={() => (authMode ? handleDeleteAuth(u.id) : (onDeleteUser?.(u.id), setLocalUsers((p) => p.filter((x) => x.id !== u.id))))}
                            >
                              <Trash2 className="size-3.5" aria-hidden />
                            </Button>
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Content>
              </Table.ScrollContainer>
            </Table>
          </div>

          {/* Permission editor */}
          {selected && (
            <Card variant="secondary" className="mt-4 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[13px] font-semibold text-foreground">
                  Permissions · {selected.name}
                </p>
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => {
                    const perms = [...ROLE_DEFAULT_PERMISSIONS[selected.role]];
                    if (authMode) {
                      updateUser(adminToken!, selected.id, { permissions: perms }).then(() => {
                        setAuthUsers((prev) => prev.map((x) => (x.id === selected.id ? { ...x, permissions: perms } : x)));
                      }).catch((e) => setAuthErr((e as Error)?.message));
                    } else {
                      onUpdateUser?.(selected.id, { permissions: perms });
                      setLocalUsers((prev) => prev.map((x) => (x.id === selected.id ? { ...x, permissions: perms } : x)));
                    }
                  }}
                >
                  Reset to role defaults
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ALL_MODULES.map((m) => (
                  <label key={m} className="flex items-center gap-2 text-[13px] text-foreground">
                    <input
                      type="checkbox"
                      checked={selected.permissions.includes(m)}
                      onChange={(e) => {
                        if (authMode) handleToggleAuthPermission(selected.id, m, e.target.checked);
                        else toggleLocalPermission(selected.id, m, e.target.checked);
                      }}
                      className="size-4"
                    />
                    <span>{m}</span>
                  </label>
                ))}
              </div>
            </Card>
          )}
        </PanelCard>
      )}

      {/* Change own password */}
      <PanelCard
        title="Change Password"
        description="Update your own password. Required on first login."
        actions={<KeyRound className="size-4 text-muted" aria-hidden />}
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[160px] flex-1">
            <Label>Current password</Label>
            <Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
          </div>
          <div className="min-w-[160px] flex-1">
            <Label>New password (min 8)</Label>
            <Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          </div>
          <Button onPress={handleChangePassword} isDisabled={!oldPw || newPw.length < 8}>
            Update
          </Button>
        </div>
        {pwMsg && <p className="mt-2 text-sm text-muted">{pwMsg}</p>}
      </PanelCard>

      {onLogout && (
        <Button variant="danger-soft" onPress={onLogout} className="self-start">
          <LogOut className="size-4" aria-hidden /> Sign out
        </Button>
      )}

      <CloudSyncPanel sync={sync} />
    </div>
  );
}