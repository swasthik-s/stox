"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Chip, Label, ListBox, Modal, NumberField, Select } from "@heroui/react";
import { ImagePlus, Play, Square, Sparkles } from "lucide-react";
import { proxiedImageUrl } from "@/lib/image-url";
import { findItemImage, imagePatch, type ImageMatch } from "@/lib/image-jobs";
import type { Item } from "@/lib/types";

type Mode = "auto" | "review";
export type Scope = "missing" | "view" | "all";
type JobStatus = "queued" | "running" | "match" | "applied" | "miss" | "error";

type Job = {
  id: string;
  name: string;
  status: JobStatus;
  confidence: number | null;
  source: string;
  notes: string;
  match: ImageMatch | null;
};

const CONCURRENCY = 3;

export type ImageBatchUpdate = {
  id: string;
  patch: Partial<Item>;
  reason: string;
};

export function BulkImageFinder({
  items,
  viewItems,
  isOpen,
  initialMode,
  initialScope,
  onClose,
  onApplyImages,
}: {
  items: Item[];
  viewItems: Item[];
  isOpen: boolean;
  initialMode: Mode;
  initialScope?: Scope;
  onClose: () => void;
  onApplyImages: (updates: ImageBatchUpdate[]) => void;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [scope, setScope] = useState<Scope>(initialScope ?? "missing");
  const [threshold, setThreshold] = useState(70);
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [running, setRunning] = useState(false);
  // Frozen at run start: applying images empties the "missing image" scope.
  const [runTotal, setRunTotal] = useState(0);
  const cancelRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setScope(initialScope ?? "missing");
    setJobs({});
    setRunning(false);
    cancelRef.current = false;
  }, [isOpen, initialMode, initialScope]);

  const targets = useMemo(() => {
    if (scope === "all") return items;
    if (scope === "view") return viewItems;
    return items.filter((item) => !item.imageUrl);
  }, [items, viewItems, scope]);

  const jobList = useMemo(
    () =>
      Object.values(jobs).sort((a, b) => {
        const rank: Record<JobStatus, number> = {
          applied: 0,
          match: 1,
          running: 2,
          error: 3,
          miss: 4,
          queued: 5,
        };
        return rank[a.status] - rank[b.status];
      }),
    [jobs]
  );

  const counts = useMemo(() => {
    let checked = 0;
    let matched = 0;
    let applied = 0;
    let missed = 0;
    for (const job of jobList) {
      if (job.status !== "queued") checked += 1;
      if (job.status === "match" || job.status === "applied") matched += 1;
      if (job.status === "applied") applied += 1;
      if (job.status === "miss" || job.status === "error") missed += 1;
    }
    return {
      checked,
      matched,
      applied,
      missed,
      total: Math.max(runTotal, jobList.length, targets.length),
    };
  }, [jobList, targets.length, runTotal]);

  const pendingMatches = jobList.filter((job) => job.status === "match" && job.match);

  function updateJob(id: string, next: Partial<Job>) {
    setJobs((prev) => {
      const current = prev[id];
      if (!current) return prev;
      return { ...prev, [id]: { ...current, ...next } };
    });
  }

  function applyMatch(job: Job) {
    if (!job.match) return;
    onApplyImages([
      {
        id: job.id,
        patch: imagePatch(job.match),
        reason: `Image matched from ${job.match.source} (${job.match.confidence}%)`,
      },
    ]);
    updateJob(job.id, { status: "applied" });
  }

  function applyAllMatches() {
    const updates: ImageBatchUpdate[] = [];
    for (const job of pendingMatches) {
      if (!job.match) continue;
      updates.push({
        id: job.id,
        patch: imagePatch(job.match),
        reason: `Image matched from ${job.match.source} (${job.match.confidence}%)`,
      });
    }
    if (updates.length > 0) onApplyImages(updates);
    setJobs((prev) => {
      const next = { ...prev };
      for (const update of updates) {
        const job = next[update.id];
        if (job) next[update.id] = { ...job, status: "applied" };
      }
      return next;
    });
  }

  async function run() {
    if (running || targets.length === 0) return;
    cancelRef.current = false;
    setRunning(true);
    setRunTotal(targets.length);

    const initial: Record<string, Job> = {};
    for (const item of targets) {
      initial[item.id] = {
        id: item.id,
        name: item.name,
        status: "queued",
        confidence: null,
        source: "",
        notes: "",
        match: null,
      };
    }
    setJobs(initial);

    let cursor = 0;
    const worker = async () => {
      while (!cancelRef.current) {
        const index = cursor;
        cursor += 1;
        if (index >= targets.length) return;
        const item = targets[index];
        updateJob(item.id, { status: "running" });
        try {
          const result = await findItemImage(item);
          if (!result.match) {
            updateJob(item.id, {
              status: "miss",
              notes: result.notes || "No candidate image found.",
            });
          } else {
            const match = result.match;
            updateJob(item.id, {
              status: "match",
              confidence: match.confidence,
              source: match.source,
              match,
              notes: result.notes,
            });
            if (mode === "auto" && match.confidence >= threshold) {
              onApplyImages([
                {
                  id: item.id,
                  patch: imagePatch(match),
                  reason: `Autonomous image match ${match.confidence}% · ${match.source}`,
                },
              ]);
              updateJob(item.id, { status: "applied" });
            }
          }
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            updateJob(item.id, { status: "queued" });
            return;
          }
          updateJob(item.id, { status: "error", notes: "Image lookup failed." });
        }
        // Small pause keeps the upstream services inside their rate limits.
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
    setRunning(false);
  }

  function stop() {
    cancelRef.current = true;
    setRunning(false);
  }

  const progress = counts.total > 0 ? Math.round((counts.checked / counts.total) * 100) : 0;

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} variant="blur">
      <Modal.Container size="lg">
        <Modal.Dialog className="max-w-[880px]">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Product image finder</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="max-h-[70vh] overflow-y-auto">
            <p className="mb-4 text-xs text-muted">
              Searches an image for every item in the chosen scope, scoring each result against the product name,
              brand and pack size. Autonomous mode attaches anything at or above the confidence threshold; review
              mode waits for a click per image.
            </p>

            <div className="mb-3 flex flex-wrap items-end gap-3">
              <div className="flex gap-1.5 rounded-lg border border-separator p-1">
                <Button
                  size="sm"
                  variant={mode === "auto" ? "primary" : "ghost"}
                  onPress={() => setMode("auto")}
                >
                  <Sparkles className="size-3.5" aria-hidden /> Autonomous
                </Button>
                <Button
                  size="sm"
                  variant={mode === "review" ? "primary" : "ghost"}
                  onPress={() => setMode("review")}
                >
                  Review first
                </Button>
              </div>

              <NumberField
                aria-label="Confidence threshold"
                className="w-36"
                minValue={30}
                maxValue={95}
                value={threshold}
                onChange={(value) => setThreshold(value ?? 70)}
              >
                <Label>Attach at ≥ %</Label>
                <NumberField.Group>
                  <NumberField.Input />
                </NumberField.Group>
              </NumberField>

              <div className="w-56">
                <Select
                  aria-label="Scope"
                  value={scope}
                  onChange={(key) => setScope((key as Scope) ?? "missing")}
                >
                  <Label>Scope</Label>
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox>
                      <ListBox.Item id="missing" textValue="Items without an image">
                        Items without an image
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                      <ListBox.Item id="view" textValue="Current Item Master view">
                        Current view ({viewItems.length})
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                      <ListBox.Item id="all" textValue="Whole catalogue">
                        Whole catalogue ({items.length})
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    </ListBox>
                  </Select.Popover>
                </Select>
              </div>

              <div className="flex gap-2">
                <Button size="sm" onPress={run} isDisabled={running || targets.length === 0}>
                  <Play className="size-3.5" aria-hidden /> {running ? "Running…" : `Find ${targets.length} images`}
                </Button>
                {running && (
                  <Button size="sm" variant="secondary" onPress={stop}>
                    <Square className="size-3.5" aria-hidden /> Stop
                  </Button>
                )}
              </div>
            </div>

            <div className="mb-1 flex items-center justify-between text-[11px] text-muted">
              <span className="nums">
                {counts.checked}/{counts.total} checked · {counts.matched} matched · {counts.applied} applied ·{" "}
                {counts.missed} missed
              </span>
              <span>{progress}%</span>
            </div>
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>

            {jobList.length === 0 ? (
              <p className="rounded-md border border-dashed border-separator px-3 py-8 text-center text-[11px] text-muted">
                {targets.length === 0
                  ? "Nothing to do in this scope — every item already has an image."
                  : `${targets.length} items ready. Start the run to fetch images.`}
              </p>
            ) : (
              <div className="flex max-h-[320px] flex-col gap-1.5 overflow-y-auto pe-1">
                {jobList.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-center gap-3 rounded-md border border-separator bg-surface-secondary p-2"
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border border-separator bg-white">
                      {job.match?.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={proxiedImageUrl(job.match.thumbnailUrl)}
                          alt={job.name}
                          className="size-full object-contain"
                          loading="lazy"
                        />
                      ) : (
                        <ImagePlus className="size-3.5 text-muted" aria-hidden />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium text-foreground">{job.name}</p>
                      <p className="truncate text-[10px] text-muted">
                        {job.status === "queued" && "Queued"}
                        {job.status === "running" && "Searching images…"}
                        {job.status === "match" && job.source}
                        {job.status === "applied" && `Applied · ${job.source}`}
                        {job.status === "miss" && (job.notes || "No candidate")}
                        {job.status === "error" && "Lookup failed"}
                      </p>
                    </div>
                    {job.confidence !== null && (
                      <Chip
                        size="sm"
                        variant="soft"
                        color={
                          job.confidence >= threshold
                            ? "success"
                            : job.confidence >= 50
                              ? "warning"
                              : "default"
                        }
                      >
                        {job.confidence}%
                      </Chip>
                    )}
                    {job.status === "match" && (
                      <Button size="sm" variant="secondary" onPress={() => applyMatch(job)}>
                        Use
                      </Button>
                    )}
                    {job.status === "applied" && (
                      <Chip size="sm" variant="soft" color="success">
                        Applied
                      </Chip>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Modal.Body>
          <Modal.Footer className="justify-between">
            <span className="text-[11px] text-muted nums">
              {counts.applied > 0
                ? `${counts.applied} image${counts.applied === 1 ? "" : "s"} attached`
                : "Nothing attached yet"}
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" onPress={onClose}>
                Close
              </Button>
              <Button onPress={applyAllMatches} isDisabled={pendingMatches.length === 0}>
                Apply {pendingMatches.length} match{pendingMatches.length === 1 ? "" : "es"}
              </Button>
            </div>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
