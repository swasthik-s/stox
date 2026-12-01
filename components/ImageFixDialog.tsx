"use client";

import { useEffect, useState } from "react";
import { Button, Chip, Input, Label, Modal, SearchField, TextField } from "@heroui/react";
import { ExternalLink, ImageIcon, ImagePlus, Search, Trash2 } from "lucide-react";
import { proxiedImageUrl } from "@/lib/image-url";
import type { ImageCandidate, ImageSearchCandidate, ImageSearchResponse, Item } from "@/lib/types";

type Choice = { imageUrl: string; source: string; confidence: number };

export type ImagePatch = {
  imageUrl: string;
  imageSource: string;
  imageConfidence: number;
};

const PROVIDER_LABEL: Record<ImageSearchResponse["provider"], string> = {
  google: "Google image search",
  bing: "Image index",
  none: "No provider",
};

export function ImageFixDialog({
  item,
  isOpen,
  onClose,
  onApply,
  onRemove,
}: {
  item: Item | null;
  isOpen: boolean;
  onClose: () => void;
  onApply: (patch: ImagePatch) => void;
  onRemove: () => void;
}) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<ImageSearchCandidate[]>([]);
  const [provider, setProvider] = useState<ImageSearchResponse["provider"]>("none");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeHit, setBarcodeHit] = useState<ImageCandidate | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [pasted, setPasted] = useState("");

  const itemId = item?.id ?? null;

  useEffect(() => {
    if (!isOpen || !item) return;
    const brand = (item.brand ?? "").trim();
    const brandNeeded = brand && !item.name.toLowerCase().includes(brand.toLowerCase());
    setQuery([brandNeeded ? brand : "", item.name].filter(Boolean).join(" ").replace(/\s+/g, " ").trim());
    setResults([]);
    setChoice(null);
    setBarcodeHit(null);
    setPasted("");
    setError(null);
    setNotes("");
    setProvider("none");
  }, [isOpen, item, itemId]);

  async function runSearch() {
    if (!item) return;
    const description = query.trim();
    if (description.length < 2) {
      setError("Type at least a couple of characters to search.");
      return;
    }
    setSearching(true);
    setError(null);
    setBarcodeHit(null);
    try {
      const params = new URLSearchParams({
        q: description,
        name: item.name,
        brand: item.brand ?? "",
        category: item.category,
      });
      const response = await fetch(`/api/image-search?${params.toString()}`, { cache: "no-store" });
      const data = (await response.json()) as ImageSearchResponse & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Image search failed.");
      setResults(data.candidates);
      setProvider(data.provider);
      setNotes([data.notes, data.setup].filter(Boolean).join(" "));
      if (data.candidates.length === 0) {
        setError("No images came back for that description. Try adding the brand, size or pack.");
      } else {
        const best = data.candidates[0];
        setChoice({ imageUrl: best.imageUrl, source: `Web image · ${best.domain}`, confidence: best.confidence });
      }
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Image search failed.");
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function lookupBarcode() {
    if (!item) return;
    const barcode = item.barcode.trim();
    if (!/^[0-9]{6,14}$/.test(barcode)) {
      setError("This item has no usable barcode. Search by description instead.");
      return;
    }
    setBarcodeLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        barcode,
        name: item.name,
        brand: item.brand ?? "",
        category: item.category,
      });
      const response = await fetch(`/api/product-image?${params.toString()}`, { cache: "no-store" });
      const data = (await response.json()) as ImageCandidate & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Barcode lookup failed.");
      if (!data.found || !data.imageUrl) {
        setError(data.matchNotes || "No product image found for this barcode.");
        setBarcodeHit(null);
        return;
      }
      setBarcodeHit(data);
      setChoice({
        imageUrl: data.imageUrl,
        source: `Barcode · ${data.source ?? "product database"}`,
        confidence: data.confidence ?? 0,
      });
    } catch (lookupError) {
      setError(lookupError instanceof Error ? lookupError.message : "Barcode lookup failed.");
    } finally {
      setBarcodeLoading(false);
    }
  }

  function usePasted() {
    const url = pasted.trim();
    if (!/^https:\/\//i.test(url)) {
      setError("Paste a full https:// image link.");
      return;
    }
    setError(null);
    setChoice({ imageUrl: url, source: "Manual link", confidence: 100 });
  }

  const previewUrl = choice?.imageUrl ?? item?.imageUrl ?? null;
  const previewSrc = proxiedImageUrl(previewUrl);
  const dirty = Boolean(choice);

  function confirm() {
    if (!choice) return;
    onApply({
      imageUrl: choice.imageUrl,
      imageSource: choice.source,
      imageConfidence: choice.confidence,
    });
    onClose();
  }

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} variant="blur">
      <Modal.Container size="lg">
        <Modal.Dialog className="max-w-[900px]">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Fix product image</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="max-h-[72vh] overflow-y-auto">
            <p className="mb-4 text-xs text-muted">
              {item ? (
                <>
                  <span className="font-semibold text-foreground">{item.name}</span>
                  {item.brand ? ` · ${item.brand}` : ""} · <span className="mono">{item.barcode}</span>
                </>
              ) : (
                "Select an item first."
              )}
            </p>

            <div className="grid gap-5 md:grid-cols-[220px_1fr]">
              <aside className="flex flex-col gap-2">
                <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-separator bg-white">
                  {previewSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewSrc}
                      alt={item?.name ?? "Product image"}
                      className="size-full object-contain p-2"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-muted">
                      <ImageIcon className="size-6" aria-hidden />
                      <span className="text-[11px]">No image yet</span>
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold text-foreground">
                    {choice ? "Selected image" : item?.imageUrl ? "Current image" : "Preview"}
                  </p>
                  <p className="truncate text-[10px] text-muted">{choice?.source ?? item?.imageSource ?? "—"}</p>
                  {choice && (
                    <p className="text-[10px] text-muted">Match confidence {choice.confidence}%</p>
                  )}
                </div>
                <Button size="sm" onPress={confirm} isDisabled={!dirty}>
                  <ImagePlus className="size-3.5" aria-hidden />
                  Use this image
                </Button>
                {item?.imageUrl && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => {
                      onRemove();
                      onClose();
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    Remove image
                  </Button>
                )}
              </aside>

              <section className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <SearchField className="flex-1" value={query} onChange={setQuery} aria-label="Image search description">
                    <Label className="text-[11px] text-muted">Describe the product</Label>
                    <SearchField.Group>
                      <SearchField.SearchIcon />
                      <SearchField.Input
                        placeholder="e.g. Nutella hazelnut spread 750g jar"
                        onKeyDown={(event) => {
                          if (event.key === "Enter") void runSearch();
                        }}
                      />
                      <SearchField.ClearButton />
                    </SearchField.Group>
                  </SearchField>
                  <Button size="sm" onPress={runSearch} isDisabled={searching}>
                    <Search className="size-3.5" aria-hidden />
                    {searching ? "Searching…" : "Search images"}
                  </Button>
                  <Button size="sm" variant="secondary" onPress={lookupBarcode} isDisabled={barcodeLoading}>
                    {barcodeLoading ? "Checking barcode…" : "By barcode"}
                  </Button>
                </div>

                {error && (
                  <p className="rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-[11px] text-warning-soft-foreground">
                    {error}
                  </p>
                )}

                {barcodeHit?.imageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setChoice({
                        imageUrl: barcodeHit.imageUrl as string,
                        source: `Barcode · ${barcodeHit.source ?? "product database"}`,
                        confidence: barcodeHit.confidence ?? 0,
                      })
                    }
                    className="flex items-center gap-3 rounded-md border border-accent/40 bg-accent-soft p-2 text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={proxiedImageUrl(barcodeHit.imageUrl)}
                      alt={barcodeHit.productName ?? item?.name ?? "Barcode match"}
                      className="size-14 shrink-0 rounded-md bg-white object-contain"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-foreground">
                        {barcodeHit.productName ?? "Barcode match"}
                      </span>
                      <span className="block truncate text-[10px] text-muted">
                        {[barcodeHit.brand, barcodeHit.quantity].filter(Boolean).join(" · ") || barcodeHit.source}
                      </span>
                      <span className="block text-[10px] text-muted">
                        {barcodeHit.confidence ?? 0}% match · {barcodeHit.source}
                      </span>
                    </span>
                    <Chip size="sm" variant="soft" color="accent">
                      Use
                    </Chip>
                  </button>
                )}

                {results.length > 0 && (
                  <>
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                        {results.length} candidates
                      </p>
                      <span className="text-[10px] text-muted">{PROVIDER_LABEL[provider]}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {results.map((candidate) => {
                        const active = choice?.imageUrl === candidate.imageUrl;
                        return (
                          <button
                            key={candidate.id}
                            type="button"
                            onClick={() =>
                              setChoice({
                                imageUrl: candidate.imageUrl,
                                source: `Web image · ${candidate.domain}`,
                                confidence: candidate.confidence,
                              })
                            }
                            className={`group relative flex flex-col gap-1 rounded-md border p-1.5 text-left transition ${
                              active
                                ? "border-accent bg-accent-soft"
                                : "border-separator bg-surface-secondary hover:border-accent/60"
                            }`}
                          >
                            <span className="flex aspect-square items-center justify-center overflow-hidden rounded bg-white">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={proxiedImageUrl(candidate.thumbnailUrl) ?? candidate.thumbnailUrl}
                                alt={candidate.title}
                                loading="lazy"
                                className="size-full object-contain"
                              />
                            </span>
                            <span className="flex items-center justify-between gap-1">
                              <span className="truncate text-[10px] text-muted">{candidate.domain}</span>
                              <Chip
                                size="sm"
                                variant="soft"
                                color={
                                  candidate.confidence >= 70
                                    ? "success"
                                    : candidate.confidence >= 45
                                      ? "warning"
                                      : "default"
                                }
                              >
                                {candidate.confidence}%
                              </Chip>
                            </span>
                            <span className="line-clamp-2 text-[10px] leading-tight text-foreground">
                              {candidate.title}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {choice && (
                      <div className="flex flex-wrap items-center gap-2 rounded-md border border-separator bg-surface-secondary px-3 py-2">
                        <span className="min-w-0 flex-1 truncate text-[10px] text-muted">
                          {choice.source}
                          {results.find((c) => c.imageUrl === choice.imageUrl)?.sourceUrl
                            ? " · source page available"
                            : ""}
                        </span>
                        {results.find((c) => c.imageUrl === choice.imageUrl)?.sourceUrl && (
                          <a
                            href={results.find((c) => c.imageUrl === choice.imageUrl)?.sourceUrl ?? "#"}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                          >
                            Open page
                            <ExternalLink className="size-3" aria-hidden />
                          </a>
                        )}
                      </div>
                    )}
                  </>
                )}

                {!searching && results.length === 0 && !error && (
                  <p className="rounded-md border border-dashed border-separator px-3 py-6 text-center text-[11px] text-muted">
                    Search by description to load candidate pack shots, or look the image up by barcode.
                  </p>
                )}

                {searching && (
                  <p className="rounded-md border border-dashed border-separator px-3 py-6 text-center text-[11px] text-muted">
                    Searching images for “{query}”…
                  </p>
                )}

                <div className="mt-1 border-t border-separator pt-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <TextField className="flex-1" value={pasted} onChange={setPasted} aria-label="Paste image URL">
                      <Label className="text-[11px] text-muted">Or paste an image link</Label>
                      <Input placeholder="https://…/product.jpg" className="mono text-xs" />
                    </TextField>
                    <Button size="sm" variant="secondary" onPress={usePasted} isDisabled={!pasted.trim()}>
                      Preview link
                    </Button>
                  </div>
                  {notes && <p className="mt-2 text-[10px] text-muted">{notes}</p>}
                </div>
              </section>
            </div>
          </Modal.Body>
          <Modal.Footer className="justify-between">
            <Button variant="ghost" onPress={onClose}>
              Cancel
            </Button>
            <Button onPress={confirm} isDisabled={!dirty}>
              Save image
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
