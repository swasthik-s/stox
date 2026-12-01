"use client";

import { useState, type ReactNode } from "react";
import {
  Alert,
  AlertDialog,
  Button,
  Card,
  Chip,
  Separator,
} from "@heroui/react";
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { PanelCard } from "@/components/ui";
import { notify } from "@/lib/notify";
import { sqlEditorUrl, supabaseProjectRef } from "@/lib/supabase/client";
import type { CloudSync } from "@/lib/use-cloud-sync";

type Props = {
  sync: CloudSync;
  onSeedCloud: () => Promise<void> | void;
};

function Fact({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[11px] uppercase tracking-wide text-muted">{label}</dt>
      <dd
        className={`text-sm font-medium text-foreground ${mono ? "mono text-[13px]" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}

export function CloudSyncPanel({ sync, onSeedCloud }: Props) {
  const [copyState, setCopyState] = useState<"idle" | "copying" | "copied">(
    "idle"
  );
  const busy = sync.status === "connecting" || sync.status === "syncing";
  const lastSync = sync.lastSyncedAt
    ? sync.lastSyncedAt.toLocaleString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

  async function copySetupSql() {
    setCopyState("copying");
    try {
      const response = await fetch("/api/setup-sql", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the setup SQL file.");
      const sql = await response.text();
      await navigator.clipboard.writeText(sql);
      setCopyState("copied");
      notify("Setup SQL copied", {
        description:
          "Paste it into the Supabase SQL editor and press Run, then click Retry here.",
        variant: "success",
      });
      window.setTimeout(() => setCopyState("idle"), 2500);
    } catch (cause) {
      setCopyState("idle");
      notify("Could not copy setup SQL", {
        description:
          cause instanceof Error
            ? cause.message
            : "Copy it manually from supabase/migrations/202611300003_workspace_sync.sql.",
        variant: "danger",
      });
    }
  }

  return (
    <PanelCard
      title="Supabase cloud sync"
      description="Persist the shared item master, approvals and audit trail to Postgres and restore them on any browser."
      actions={
        <Chip size="sm" variant="soft" color={sync.configured ? "accent" : "default"}>
          {sync.configured ? "Connected project" : "Not configured"}
        </Chip>
      }
    >
      <div className="flex flex-col gap-4">
        {!sync.configured && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Cloud sync is off</Alert.Title>
              <Alert.Description>
                Add the Supabase project URL and publishable key to{" "}
                <span className="mono">.env.local</span>, then restart the dev
                server. The app keeps working locally without them.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        {sync.error && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Sync failed</Alert.Title>
              <Alert.Description>{sync.error}</Alert.Description>
              {sync.errorHint && (
                <Alert.Description>{sync.errorHint}</Alert.Description>
              )}
            </Alert.Content>
            <Button size="sm" variant="secondary" onPress={() => void sync.retry()}>
              Retry
            </Button>
          </Alert>
        )}

        <Card variant="secondary" className="p-4">
          <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <Fact
              label="Project"
              value={supabaseProjectRef || "Not configured"}
              mono
            />
            <Fact label="Workspace" value={sync.workspace} mono />
            <Fact
              label="Access"
              value={
                sync.isPublic ? (
                  <Chip size="sm" variant="soft" color="warning">
                    Public demo
                  </Chip>
                ) : (
                  <Chip size="sm" variant="soft" color="default">
                    Restricted
                  </Chip>
                )
              }
            />
            <Fact label="Last sync" value={<span className="nums">{lastSync}</span>} />
            <Fact
              label="Cloud revision"
              value={
                <span className="nums">
                  {sync.revision === null ? "—" : sync.revision.toLocaleString()}
                </span>
              }
            />
            <Fact
              label="Cloud data"
              value={
                <Chip
                  size="sm"
                  variant="soft"
                  color={sync.hasCloudData ? "success" : "default"}
                >
                  {sync.hasCloudData ? "Present" : "Empty"}
                </Chip>
              }
            />
          </dl>
        </Card>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onPress={() => void sync.push()}
            isDisabled={!sync.configured || busy}
          >
            <CloudUpload className="size-4" aria-hidden />
            Push local to cloud
          </Button>

          <AlertDialog>
            <Button
              size="sm"
              variant="secondary"
              isDisabled={!sync.configured || busy}
            >
              <CloudDownload className="size-4" aria-hidden />
              Pull cloud to local
            </Button>
            <AlertDialog.Backdrop>
              <AlertDialog.Container>
                <AlertDialog.Dialog className="sm:max-w-[440px]">
                  <AlertDialog.CloseTrigger />
                  <AlertDialog.Header>
                    <AlertDialog.Icon status="warning" />
                    <AlertDialog.Heading>
                      Replace local data with cloud?
                    </AlertDialog.Heading>
                  </AlertDialog.Header>
                  <AlertDialog.Body>
                    <p className="text-sm text-muted">
                      Unsaved edits in this browser will be replaced by the
                      latest cloud revision. The cloud workspace itself is not
                      cleared.
                    </p>
                  </AlertDialog.Body>
                  <AlertDialog.Footer>
                    <Button slot="close" variant="tertiary">
                      Cancel
                    </Button>
                    <Button
                      slot="close"
                      variant="secondary"
                      onPress={() => void sync.pull()}
                    >
                      Pull from cloud
                    </Button>
                  </AlertDialog.Footer>
                </AlertDialog.Dialog>
              </AlertDialog.Container>
            </AlertDialog.Backdrop>
          </AlertDialog>

          <Button
            size="sm"
            variant="secondary"
            onPress={() => void onSeedCloud()}
            isDisabled={!sync.configured || busy}
          >
            <Database className="size-4" aria-hidden />
            Load demo &amp; sync
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onPress={() => void copySetupSql()}
            isDisabled={copyState === "copying"}
          >
            {copyState === "copied" ? (
              <Check className="size-4" aria-hidden />
            ) : (
              <Copy className="size-4" aria-hidden />
            )}
            {copyState === "copied" ? "SQL copied" : "Copy setup SQL"}
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onPress={() => void sync.retry()}
            isDisabled={!sync.configured || busy}
          >
            <RefreshCw className="size-4" aria-hidden />
            Retry
          </Button>
        </div>

        <Separator />

        <div className="flex flex-col gap-2 text-xs text-muted">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <Cloud className="size-3.5" aria-hidden />
            First-time setup
          </p>
          <p>
            Run{" "}
            <span className="mono text-foreground">
              supabase/migrations/202611300003_workspace_sync.sql
            </span>{" "}
            in the{" "}
            <a
              href={sqlEditorUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-accent underline underline-offset-2"
            >
              Supabase SQL editor
            </a>
            . It creates the sync tables, row-level security policies and seeds
            the <span className="mono text-foreground">{sync.workspace}</span>{" "}
            workspace.
          </p>
          <p className="flex items-start gap-1.5">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Only the publishable key is used in the browser. Never put a
            service_role or secret key in a{" "}
            <span className="mono">NEXT_PUBLIC_*</span> variable.
          </p>
        </div>

        {sync.isPublic && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Shared public workspace</Alert.Title>
              <Alert.Description>
                Anyone with this project URL and the publishable key can read and
                write the <span className="mono">{sync.workspace}</span> workspace.
                Use it for demo data only and add Supabase Auth before storing
                real commercial data.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        )}
      </div>
    </PanelCard>
  );
}
