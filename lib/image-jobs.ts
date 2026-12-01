"use client";

import type { ImageCandidate, ImageSearchResponse, Item } from "@/lib/types";

export type ImageMatch = {
  imageUrl: string;
  thumbnailUrl: string;
  confidence: number;
  source: string;
  title: string;
  origin: "description" | "barcode";
};

export type MatchResult = { match: ImageMatch | null; notes: string };

/**
 * Finds the best image for one item: description search first (it works for
 * every category), then the barcode databases as a fallback. The higher
 * confidence wins; on a tie the barcode hit is preferred because it is the
 * exact product record.
 */
export async function findItemImage(item: Item, signal?: AbortSignal): Promise<MatchResult> {
  const notes: string[] = [];
  let best: ImageMatch | null = null;

  try {
    const params = new URLSearchParams({
      name: item.name,
      brand: item.brand ?? "",
      category: item.category,
      limit: "6",
    });
    const response = await fetch(`/api/image-search?${params.toString()}`, {
      cache: "no-store",
      signal,
    });
    if (response.ok) {
      const data = (await response.json()) as ImageSearchResponse;
      const top = data.candidates[0];
      if (top) {
        best = {
          imageUrl: top.imageUrl,
          thumbnailUrl: top.thumbnailUrl,
          confidence: top.confidence,
          source: `Web image · ${top.domain}`,
          title: top.title,
          origin: "description",
        };
      } else {
        notes.push("No web image matched the description.");
      }
    } else {
      notes.push(`Image search returned ${response.status}.`);
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    notes.push("Image search failed.");
  }

  const barcode = item.barcode.trim();
  if ((!best || best.confidence < 60) && /^[0-9]{6,14}$/.test(barcode)) {
    try {
      const params = new URLSearchParams({
        barcode,
        name: item.name,
        brand: item.brand ?? "",
        category: item.category,
      });
      const response = await fetch(`/api/product-image?${params.toString()}`, {
        cache: "no-store",
        signal,
      });
      if (response.ok) {
        const data = (await response.json()) as ImageCandidate;
        if (data.found && data.imageUrl) {
          const barcodeMatch: ImageMatch = {
            imageUrl: data.imageUrl,
            thumbnailUrl: data.imageUrl,
            confidence: data.confidence ?? 0,
            source: `Barcode · ${data.source ?? "product database"}`,
            title: data.productName ?? item.name,
            origin: "barcode",
          };
          if (!best || barcodeMatch.confidence >= best.confidence) best = barcodeMatch;
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
    }
  }

  return { match: best, notes: notes.join(" ") };
}

export function imagePatch(match: ImageMatch): Partial<Item> {
  return {
    imageUrl: match.imageUrl,
    imageSource: match.source,
    imageConfidence: match.confidence,
  };
}
