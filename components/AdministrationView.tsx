"use client";

import { Card, Chip, Label, ListBox, Select } from "@heroui/react";
import { Shield } from "lucide-react";
import { UserRole } from "@/lib/types";
import { PanelCard } from "@/components/ui";
import { CloudSyncPanel } from "@/components/CloudSyncPanel";
import type { CloudSync } from "@/lib/use-cloud-sync";

type Props = {
  currentRole: UserRole;
  sync: CloudSync;
  onChangeRole: (role: UserRole) => void;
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

export function AdministrationView({ currentRole, sync, onChangeRole }: Props) {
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

      <CloudSyncPanel sync={sync} />
    </div>
  );
}
