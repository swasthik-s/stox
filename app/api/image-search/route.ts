import { NextRequest, NextResponse } from "next/server";
import {
  buildSearchQuery,
  googleConfigured,
  rankCandidates,
  readCachedSearch,
  searchWebImages,
  writeCachedSearch,
} from "@/lib/image-search";
import type { ImageSearchResponse } from "@/lib/types";

/**
 * Image search by description: `GET /api/image-search?q=nutella+750g&brand=Ferrero`
 * or `?name=...&brand=...`. Google image search answers when its API key and
 * search-engine id are configured; otherwise a keyless public image index does.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const name = (params.get("name") ?? "").trim();
  const brand = (params.get("brand") ?? "").trim();
  const category = (params.get("category") ?? "").trim();
  const packSize = Number(params.get("packSize") ?? "");
  const explicit = (params.get("q") ?? "").trim();
  const limit = Math.min(24, Math.max(4, Number(params.get("limit") ?? 12) || 12));

  const query =
    explicit ||
    buildSearchQuery({
      name,
      brand,
      category,
      packSize: Number.isFinite(packSize) && packSize > 1 ? packSize : null,
    });

  if (query.length < 2) {
    return NextResponse.json(
      { error: "Type a short description or product name to search images." },
      { status: 400 }
    );
  }

  const cacheKey = `${query.toLowerCase()}|${limit}`;
  const cached = readCachedSearch(cacheKey);
  if (cached) {
    const payload: ImageSearchResponse = {
      provider: cached.provider,
      query,
      candidates: cached.candidates,
      notes: `${cached.notes} (cached)`,
    };
    return NextResponse.json(payload, { headers: { "cache-control": "no-store" } });
  }

  const outcome = await searchWebImages(query, limit);
  const candidates = rankCandidates(outcome.hits, { name: name || query, brand, packSize }, limit);

  if (candidates.length > 0) {
    writeCachedSearch(cacheKey, candidates, outcome.provider, outcome.notes);
  }

  const payload: ImageSearchResponse = {
    provider: candidates.length === 0 && outcome.hits.length === 0 ? "none" : outcome.provider,
    query,
    candidates,
    notes: outcome.notes,
    ...(googleConfigured()
      ? {}
      : { setup: "Add GOOGLE_CSE_API_KEY and GOOGLE_CSE_ID to search Google images instead." }),
  };

  return NextResponse.json(payload, { headers: { "cache-control": "no-store" } });
}
