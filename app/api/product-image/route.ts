import { NextRequest, NextResponse } from "next/server";
import type { ImageCandidate } from "@/lib/types";

/**
 * Real product-image lookup by barcode.
 *
 * Uses the public Open *Facts APIs (Open Food Facts, Open Beauty Facts,
 * Open Pet Food Facts, Open Products Facts). They need no API key, but ask for
 * a descriptive User-Agent and allow only ~15 product lookups per minute per IP,
 * so results are cached and misses are negatively cached.
 */

type Dataset = { label: string; origin: string; licence: string };

const FOOD: Dataset = {
  label: "Open Food Facts",
  origin: "https://world.openfoodfacts.org",
  licence: "ODbL / CC-BY-SA images",
};
const BEAUTY: Dataset = {
  label: "Open Beauty Facts",
  origin: "https://world.openbeautyfacts.org",
  licence: "ODbL / CC-BY-SA images",
};
const PET: Dataset = {
  label: "Open Pet Food Facts",
  origin: "https://world.openpetfoodfacts.org",
  licence: "ODbL / CC-BY-SA images",
};
const PRODUCTS: Dataset = {
  label: "Open Products Facts",
  origin: "https://world.openproductsfacts.org",
  licence: "ODbL / CC-BY-SA images",
};

/**
 * Each lookup costs one upstream request against a ~15/min/IP budget, so only
 * the databases that can plausibly hold the category are queried.
 */
function datasetsForCategory(category: string): Dataset[] {
  const value = category.toLowerCase();
  if (/beauty|cosmetic|personal care|skin|hair|shampoo/.test(value)) return [BEAUTY, FOOD];
  if (/pet|animal|cat |dog /.test(value)) return [PET, FOOD];
  if (/house|home|kitchen|clean|detergent|paper/.test(value)) return [PRODUCTS, FOOD];
  return [FOOD, BEAUTY];
}

const FIELDS = [
  "code",
  "product_name",
  "brands",
  "quantity",
  "image_front_small_url",
  "image_front_url",
  "image_url",
].join(",");

const PRODUCT_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

const STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "of",
  "in",
  "pk",
  "pack",
  "pcs",
  "pc",
  "g",
  "kg",
  "mg",
  "ml",
  "l",
  "x",
]);

type RawProduct = {
  source: string;
  licence: string;
  productName: string | null;
  brand: string | null;
  quantity: string | null;
  imageUrl: string | null;
};

type CacheEntry = { expires: number; product: RawProduct | null };

const cache = new Map<string, CacheEntry>();

function userAgent(): string {
  const contact = (process.env.STOX_CONTACT_EMAIL ?? "").trim();
  return `STOX/0.2 (${contact || "retail-intelligence-prototype"})`;
}

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((t) => t.length > 1 && !STOPWORDS.has(t))
  );
}

/**
 * Overlap score built for retail names: a short catalogue word like "Nutella"
 * should still match a long item description. Recall is weighted above
 * precision so extra pack/size words do not collapse the score.
 */
function overlapScore(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  const recall = shared / Math.min(a.size, b.size);
  const precision = shared / Math.max(a.size, b.size);
  return 0.7 * recall + 0.3 * precision;
}

type UpstreamProduct = {
  product_name?: string;
  brands?: string;
  quantity?: string;
  image_front_small_url?: string;
  image_front_url?: string;
  image_url?: string;
};

async function fetchDataset(
  dataset: Dataset,
  barcode: string
): Promise<{ product: RawProduct | null; rateLimited: boolean }> {
  const url = `${dataset.origin}/api/v3/product/${barcode}?fields=${FIELDS}`;
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent(), Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });

  if (response.status === 429 || response.status === 403) {
    return { product: null, rateLimited: true };
  }
  if (!response.ok) return { product: null, rateLimited: false };

  const body = (await response.json()) as {
    status?: string;
    product?: UpstreamProduct;
  };
  if (body.status !== "success" || !body.product) {
    return { product: null, rateLimited: false };
  }

  const upstream = body.product;
  const imageUrl =
    upstream.image_front_url ?? upstream.image_url ?? upstream.image_front_small_url ?? null;

  return {
    product: {
      source: dataset.label,
      licence: dataset.licence,
      productName: upstream.product_name?.trim() || null,
      brand: upstream.brands?.split(",")[0]?.trim() || null,
      quantity: upstream.quantity?.trim() || null,
      imageUrl,
    },
    rateLimited: false,
  };
}

function scoreCandidate(
  product: RawProduct,
  itemName: string,
  itemBrand: string
): { confidence: number; notes: string } {
  const nameScore = overlapScore(tokenize(itemName), tokenize(product.productName ?? ""));
  const itemBrandTokens = tokenize(itemBrand);
  const brandScore =
    itemBrandTokens.size === 0
      ? nameScore
      : overlapScore(itemBrandTokens, tokenize(product.brand ?? ""));
  const confidence = Math.round((0.65 * nameScore + 0.35 * brandScore) * 100);
  return {
    confidence,
    notes: `Name similarity ${Math.round(nameScore * 100)}%, brand match ${Math.round(brandScore * 100)}%.`,
  };
}

export async function GET(request: NextRequest) {
  const barcode = (request.nextUrl.searchParams.get("barcode") ?? "").trim();
  const name = request.nextUrl.searchParams.get("name") ?? "";
  const brand = request.nextUrl.searchParams.get("brand") ?? "";
  const category = request.nextUrl.searchParams.get("category") ?? "";

  if (!/^[0-9]{6,14}$/.test(barcode)) {
    return NextResponse.json(
      { error: "A numeric barcode with 6–14 digits is required." },
      { status: 400 }
    );
  }

  const datasets = datasetsForCategory(category);
  const cacheKey = `${barcode}|${datasets.map((d) => d.label).join(",")}`;
  const checkedSources: string[] = [];
  const cached = cache.get(cacheKey);

  if (cached && cached.expires > Date.now()) {
    if (!cached.product) {
      const empty: ImageCandidate = {
        found: false,
        barcode,
        source: null,
        licence: null,
        productName: null,
        brand: null,
        quantity: null,
        imageUrl: null,
        confidence: null,
        matchNotes: "No match in the Open *Facts databases (cached).",
        checkedSources: datasets.map((d) => d.label),
      };
      return NextResponse.json(empty, { headers: { "cache-control": "no-store" } });
    }
    return NextResponse.json(
      buildCandidate(barcode, cached.product, name, brand, datasets.map((d) => d.label)),
      { headers: { "cache-control": "no-store" } }
    );
  }

  let rateLimited = false;
  let found: RawProduct | null = null;

  for (const dataset of datasets) {
    checkedSources.push(dataset.label);
    try {
      const result = await fetchDataset(dataset, barcode);
      if (result.rateLimited) {
        rateLimited = true;
        break;
      }
      if (result.product) {
        found = result.product;
        break;
      }
    } catch {
      // Network/timeout on one dataset should not block the others.
    }
  }

  if (!found && rateLimited) {
    const limited: ImageCandidate = {
      found: false,
      barcode,
      source: null,
      licence: null,
      productName: null,
      brand: null,
      quantity: null,
      imageUrl: null,
      confidence: null,
      rateLimited: true,
      matchNotes:
        "Open Food Facts allows ~15 lookups per minute per IP. Wait a minute, then retry.",
      checkedSources,
    };
    return NextResponse.json(limited, { headers: { "cache-control": "no-store" } });
  }

  cache.set(cacheKey, {
    expires: Date.now() + (found ? PRODUCT_TTL_MS : MISS_TTL_MS),
    product: found,
  });
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }

  if (!found) {
    const miss: ImageCandidate = {
      found: false,
      barcode,
      source: null,
      licence: null,
      productName: null,
      brand: null,
      quantity: null,
      imageUrl: null,
      confidence: null,
      matchNotes: "No product with this barcode was found in the Open *Facts databases.",
      checkedSources,
    };
    return NextResponse.json(miss, { headers: { "cache-control": "no-store" } });
  }

  return NextResponse.json(buildCandidate(barcode, found, name, brand, checkedSources), {
    headers: { "cache-control": "no-store" },
  });
}

function buildCandidate(
  barcode: string,
  product: RawProduct,
  name: string,
  brand: string,
  checkedSources: string[]
): ImageCandidate {
  const scored = scoreCandidate(product, name || product.productName || "", brand);
  return {
    found: true,
    barcode,
    source: product.source,
    licence: product.licence,
    productName: product.productName,
    brand: product.brand,
    quantity: product.quantity,
    imageUrl: product.imageUrl,
    confidence: scored.confidence,
    matchNotes: scored.notes,
    checkedSources,
  };
}
