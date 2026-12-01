"use client";

import { useRef, useState } from "react";
import { Alert, Button, Card, Chip, Label, ListBox, Select, Separator } from "@heroui/react";
import { Shield, Upload } from "lucide-react";
import { mergeSupplementalCsv } from "@/lib/csv";
import { ImportFileType, Item, UserRole } from "@/lib/types";
import { PanelCard } from "@/components/ui";
import { CloudSyncPanel } from "@/components/CloudSyncPanel";
import type { CloudSync } from "@/lib/use-cloud-sync";

type Props = {
  items: Item[];
  currentRole: UserRole;
  sync: CloudSync;
  onSeedCloud: () => Promise<void> | void;
  onChangeRole: (role: UserRole) => void;
  onUpdateItems: (next: Item[], summary: string) => void;
  onImportItemMaster: (file?: File) => void;
};

const ROLES: UserRole[] = [
  "Administrator",
  "Management",
  "Pricing Manager",
  "Purchasing Staff",
  "Inventory Staff",
  "Viewer",
];

const FILE_TYPES: { value: ImportFileType; label: string }[] = [
  { value: "item_master", label: "1. Item Master (Base Catalogue)" },
  { value: "sales_report", label: "2. Item-wise Sales Report (7d / 30d / 90d)" },
  { value: "stock_report", label: "3. Stock & Expiry Report (PCS / Outer / Expiry)" },
  { value: "competitor_survey", label: "4. Competitor Price Survey (Nesto / Viva / Lulu)" },
  { value: "supplier_info", label: "5. Supplier Info & Open POs (Supplier / MOQ / Open PO)" },
];

const RBAC_ROWS: [string, string][] = [
  ["Administrator / Management", "Full access + approve all financial & catalog actions"],
  ["Pricing Manager", "Manage repricer rules + approve price changes"],
  ["Purchasing Staff", "Create PO drafts & submit for approval"],
  ["Inventory Staff", "Investigate risks, propose merges & bundle breaks"],
  ["Viewer", "Read-only access across modules"],
];

export function AdministrationView({
  items,
  currentRole,
  sync,
  onSeedCloud,
  onChangeRole,
  onUpdateItems,
  onImportItemMaster,
}: Props) {
  const [fileType, setFileType] = useState<ImportFileType>("sales_report");
  const [importStatus, setImportStatus] = useState("");
  const [importError, setImportError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  function handleSupplementalUpload(file?: File) {
    if (!file) return;
    setImportError("");
    setImportStatus("");

    if (fileType === "item_master") {
      onImportItemMaster(file);
      return;
    }

    if (items.length === 0) {
      setImportError("Import or load an Item Master before merging supplemental reports.");
      return;
    }

    file
      .text()
      .then((text) => {
        const res = mergeSupplementalCsv(items, fileType, text);
        const msg = `Merged ${fileType.replace("_", " ")}: ${res.matched} matched, ${res.unmatched} unmatched barcodes.`;
        onUpdateItems(res.updatedItems, msg);
        setImportStatus(msg);
      })
      .catch((e) => {
        setImportError(e instanceof Error ? e.message : "Failed to parse CSV.");
      });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <PanelCard
        title="Multi-File Data Import Hub"
        description="Ingest iTrade exports independently: Item Master, Sales Reports, Stock Reports, Competitor Surveys, and Supplier Info."
      >
        <div className="flex flex-col gap-4">
          <div className="w-full">
            <Select
              aria-label="Import file type"
              value={fileType}
              onChange={(k) => setFileType((k as ImportFileType) ?? "sales_report")}
            >
              <Label>Import file type</Label>
              <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {FILE_TYPES.map((t) => (
                    <ListBox.Item key={t.value} id={t.value} textValue={t.label}>
                      {t.label}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            aria-label={`Upload CSV for ${fileType.replace("_", " ")}`}
            onChange={(e) => handleSupplementalUpload(e.target.files?.[0])}
          />
          <Button className="w-full" onPress={() => fileRef.current?.click()}>
            <Upload className="size-4" aria-hidden /> Upload CSV for {fileType.replace("_", " ")}
          </Button>

          {importStatus && <Alert status="success"><Alert.Indicator /><Alert.Content><Alert.Description>{importStatus}</Alert.Description></Alert.Content></Alert>}
          {importError && <Alert status="danger"><Alert.Indicator /><Alert.Content><Alert.Description>{importError}</Alert.Description></Alert.Content></Alert>}

          <Separator />
          <p className="text-xs text-muted">
            <span className="font-semibold text-foreground">Supported matching key:</span> Barcode (leading zeroes preserved as text).
          </p>
        </div>
      </PanelCard>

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
      </div>

      <CloudSyncPanel sync={sync} onSeedCloud={onSeedCloud} />
    </div>
  );
}
