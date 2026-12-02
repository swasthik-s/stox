"use client";

import type { ReactNode } from "react";
import {
  Alert,
  Button,
  Chip,
  Popover,
  Separator,
  Spinner,
} from "@heroui/react";
import {
  Cloud,
  CloudOff,
  CloudUpload,
  RefreshCw,
  Settings2,
  WifiOff,
} from "lucide-react";
import type { CloudSync, SyncStatus as SyncStatusValue } from "@/lib/use-cloud-sync";

type Props = {
  sync: CloudSync;
  onOpenSettings: () => void;
};

const META: Record<
  SyncStatusValue,
  {
    label: string;
    color: "default" | "accent" | "success" | "warning" | "danger";
    icon: typeof Cloud;
  }
> = {
  disabled: { label: "Local only", color: "default", icon: CloudOff },
  connecting: { label: "Connecting", color: "accent", icon: Cloud },
  syncing: { label: "Syncing", color: "accent", icon: CloudUpload },
  synced: { label: "Synced", color: "success", icon: Cloud },
  error: { label: "Sync error", color: "danger", icon: CloudOff },
  offline: { label: "Offline", color: "warning", icon: WifiOff },
};

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 text-xs">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium text-foreground">{value}</span>
    </div>
  );
}

export function SyncStatus({ sync, onOpenSettings }: Props) {
  const meta = META[sync.status];
  const StatusIcon = meta.icon;
  const busy = sync.status === "connecting" || sync.status === "syncing";
  const time = sync.lastSyncedAt
    ? sync.lastSyncedAt.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <Popover>
      <Button
        variant="ghost"
        size="sm"
        className="gap-1.5 px-2"
        aria-label={`Cloud sync: ${meta.label}`}
      >
        {busy ? (
          <Spinner size="sm" />
        ) : (
          <StatusIcon className="size-4" aria-hidden />
        )}
        <span className="hidden text-xs font-medium sm:inline">{meta.label}</span>
        {sync.status === "synced" && time && (
          <span className="nums hidden text-[11px] text-muted md:inline">
            {time}
          </span>
        )}
      </Button>

      <Popover.Content className="w-[330px]" placement="bottom end">
        <Popover.Dialog>
          <Popover.Heading className="flex items-center gap-2">
            <Cloud className="size-4 text-muted" aria-hidden />
            Supabase cloud sync
          </Popover.Heading>

          <div className="mt-3 flex flex-col divide-y divide-separator">
            <Row
              label="Workspace"
              value={<span className="mono text-[11px]">{sync.workspace}</span>}
            />
            <Row
              label="Status"
              value={
                <Chip size="sm" variant="soft" color={meta.color}>
                  {meta.label}
                </Chip>
              }
            />
            <Row label="Last sync" value={time ? <span className="nums">{time}</span> : "—"} />
            <Row
              label="Cloud revision"
              value={
                <span className="nums">
                  {sync.revision === null ? "—" : sync.revision.toLocaleString()}
                </span>
              }
            />
            <Row
              label="Shared access"
              value={
                sync.isPublic ? (
                  <Chip size="sm" variant="soft" color="warning">
                    Public workspace
                  </Chip>
                ) : (
                  <Chip size="sm" variant="soft" color="default">
                    Restricted
                  </Chip>
                )
              }
            />
          </div>

          {sync.error && (
            <Alert status="danger" className="mt-3">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Cloud sync failed</Alert.Title>
                <Alert.Description>{sync.error}</Alert.Description>
                {sync.errorHint && (
                  <Alert.Description>{sync.errorHint}</Alert.Description>
                )}
              </Alert.Content>
            </Alert>
          )}

          <Separator className="my-3" />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void sync.push()}
              isDisabled={!sync.configured || busy}
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Sync now
            </Button>
            <Button size="sm" variant="ghost" onPress={onOpenSettings}>
              <Settings2 className="size-3.5" aria-hidden />
              Cloud settings
            </Button>
          </div>

          <p className="mt-3 text-[11px] text-muted">
            Local edits auto-save about 1.2s after you stop typing. Pull cloud
            data from Administration.
          </p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
