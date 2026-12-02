"use client";

import { useState } from "react";
import { Button, Card, Chip, Input, Label, ListBox, Select, Checkbox, Table } from "@heroui/react";
import { Shield, Users, Plus, Trash2 } from "lucide-react";
import { ALL_MODULES, AppUser, ModuleName, UserRole } from "@/lib/types";
import { PanelCard } from "@/components/ui";
import { CloudSyncPanel } from "@/components/CloudSyncPanel";
import type { CloudSync } from "@/lib/use-cloud-sync";

type Props = {
  currentRole: UserRole;
  currentUser: AppUser;
  users: AppUser[];
  sync: CloudSync;
  onChangeRole: (role: UserRole) => void;
  onSwitchUser: (id: string) => void;
  onAddUser: (user: AppUser) => void;
  onUpdateUser: (id: string, patch: Partial<AppUser>) => void;
  onDeleteUser: (id: string) => void;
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

export function AdministrationView({
  currentRole,
  currentUser,
  users,
  sync,
  onChangeRole,
  onSwitchUser,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
}: Props) {
  const isAdmin = currentRole === "Administrator";
  const [selectedUserId, setSelectedUserId] = useState<string>(currentUser.id);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("Viewer");

  const selected = users.find((u) => u.id === selectedUserId) ?? users[0];

  function handleAddUser() {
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
    onAddUser(user);
    setNewName("");
    setNewEmail("");
    setSelectedUserId(user.id);
  }

  function togglePermission(userId: string, module: ModuleName, checked: boolean) {
    const user = users.find((u) => u.id === userId);
    if (!user) return;
    const next = checked
      ? Array.from(new Set([...user.permissions, module]))
      : user.permissions.filter((m) => m !== module);
    // Never leave a user with zero permissions.
    onUpdateUser(userId, { permissions: next.length > 0 ? next : ["Overview"] });
  }

  return (
    <div className="flex flex-col gap-5">
      <PanelCard
        title="Role-Based Access Control (RBAC)"
        description="Switch active workspace role to test blueprint permission controls and approval authority."
        actions={<Shield className="size-4 text-muted" aria-hidden />}
      >
        <div className="flex flex-col gap-4">
          <div className="w-full max-w-xs">
            <Select aria-label="Active role" value={currentRole} onChange={(k) => onChangeRole((k as UserRole) ?? "Administrator")}>
              <Label>Active role</Label>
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
        </div>
      </PanelCard>

      <PanelCard
        title="Users & Permissions"
        description="Central management of users. Administrators can grant or revoke access to individual sections of the app per user."
        actions={<Users className="size-4 text-muted" aria-hidden />}
      >
        {!isAdmin ? (
          <p className="text-sm text-muted">Only administrators can manage users and permissions.</p>
        ) : (
          <div className="flex flex-col gap-5">
            {/* Active user switcher */}
            <div className="w-full max-w-xs">
              <Select
                aria-label="Active user"
                value={currentUser.id}
                onChange={(k) => onSwitchUser(String(k))}
              >
                <Label>Switch active user (test as)</Label>
                <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
                <Select.Popover>
                  <ListBox>
                    {users.map((u) => (
                      <ListBox.Item key={u.id} id={u.id} textValue={`${u.name} (${u.role})`}>
                        {u.name} · {u.role}<ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </Select.Popover>
              </Select>
            </div>

            {/* Add user */}
            <Card variant="secondary" className="p-3">
              <p className="mb-2 text-[12px] font-semibold text-foreground">Add user</p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[160px] flex-1">
                  <Label>Name</Label>
                  <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full name" />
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
                <Button onPress={handleAddUser} isDisabled={!newName.trim() || !newEmail.trim()}>
                  <Plus className="size-4" aria-hidden /> Add
                </Button>
              </div>
            </Card>

            {/* User list + permissions */}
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
                              onChange={(k) => onUpdateUser(u.id, { role: (k as UserRole) ?? u.role })}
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
                              <Button
                                size="sm"
                                variant="secondary"
                                onPress={() => setSelectedUserId(u.id)}
                              >
                                Permissions
                              </Button>
                              <Button
                                size="sm"
                                variant="danger-soft"
                                isDisabled={u.id === currentUser.id}
                                onPress={() => onDeleteUser(u.id)}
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

            {/* Permission editor for selected user */}
            {selected && (
              <Card variant="secondary" className="p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-foreground">
                    Permissions · {selected.name}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() =>
                      onUpdateUser(selected.id, {
                        permissions: [...ROLE_DEFAULT_PERMISSIONS[selected.role]],
                      })
                    }
                  >
                    Reset to role defaults
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {ALL_MODULES.map((m) => (
                    <label key={m} className="flex items-center gap-2 text-[13px] text-foreground">
                                              <Checkbox
                          isSelected={selected.permissions.includes(m)}
                          onChange={(checked) => togglePermission(selected.id, m, checked)}
                        >
                        <Checkbox.Content>
                          <Checkbox.Control>
                            <Checkbox.Indicator />
                          </Checkbox.Control>
                        </Checkbox.Content>
                      </Checkbox>
                      <span>{m}</span>
                    </label>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}
      </PanelCard>

      <CloudSyncPanel sync={sync} />
    </div>
  );
}