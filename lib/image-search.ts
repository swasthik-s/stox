import type { ImageSearchCandidate } from "@/lib/types";

/**
 * Web image search for catalogue items.
 *
 * Google Programmable Search (image mode) is used when credentials are
 * configured — `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_ID` (or `GOOGLE_API_KEY` +
 * `GOOGLE_CSE_CX`). Google requires a key, so without one the same query runs
 * against the keyless image index and results are labelled with the provider
 * that actually answered. Every hit is scored against the item description
 * before it is shown, so the nearest match is ranked first.
 */

export type ImageProvider = "google" | "bing";

type RawHit = {
  imageUrl: string;
  thumbnailUrl: string;
  title: string;
  sourceUrl: string | null;
  domain: string;
};

export type ProviderResult = {
  provider: ImageProvider;
  hits: RawHit[];
  notes: string;
};

const STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "from",
  "of",
  "in",
  "a",
  "an",
  "pack",
  "pcs",
  "pc",
  "ct",
  "x",
]);

/** Domains that almost always host a real pack shot rather than stock art. */
const RETAIL_DOMAINS = [
  "amazon.",
  "noon.",
  "carrefour",
  "lulu",
  "spinneys",
  "unioncoop",
  "talabat",
  "instashop",
  "waitrose",
  "pandamart",
  "tesco",
  "sainsbury",
  "ocado",
  "walmart",
  "target.",
  "ebay.",
  "aliexpress",
  "alibaba",
  "jiomart",
  "bigbasket",
  "blinkit",
  "zepto",
  "dmart",
  "reload",
  "grocery",
  "supermarket",
  "hypermarket",
  "market",
  "mart.",
  "shop",
  "store",
  "product",
];

const LOGO_PATTERN = /(logo|icon|clipart|silhouette|sprite|placeholder|no[-_]?image)/i;

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9.]+/g, " ")
      .split(" ")
      .map((t) => t.replace(/^\.+|\.+$/g, ""))
      .filter((t) => t.length > 1 && !STOPWORDS.has(t))
  );
}

function overlapScore(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  const recall = shared / Math.min(a.size, b.size);
  const precision = shared / Math.max(a.size, b.size);
  return 0.75 * recall + 0.25 * precision;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function fileNameTokens(url: string): string {
  try {
    const parsed = new URL(url);
    const file = parsed.pathname.split("/").filter(Boolean).pop() ?? "";
    return safeDecode(file).replace(/\.[a-z0-9]{2,5}$/i, "");
  } catch {
    return "";
  }
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isUsableImageUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  return !/\.svg(\?|$)/i.test(value);
}

/** Prefers a readable, specific query: brand first, then the item description. */
export function buildSearchQuery(input: {
  name: string;
  brand?: string | null;
  packSize?: number | null;
  category?: string | null;
}): string {
  const name = input.name.replace(/\s+/g, " ").trim();
  const brand = (input.brand ?? "").replace(/\s+/g, " ").trim();
  const parts: string[] = [];
  if (brand && !name.toLowerCase().includes(brand.toLowerCase())) parts.push(brand);
  parts.push(name);
  if (name && !/\d/.test(name) && input.packSize && input.packSize > 1) {
    parts.push(`${input.packSize} pack`);
  }
  const query = parts.join(" ").replace(/\s+/g, " ").trim();
  return query.slice(0, 120);
}

function googleCredentials(): { key: string; cx: string } | null {
  const key = (process.env.GOOGLE_CSE_API_KEY ?? process.env.GOOGLE_API_KEY ?? "").trim();
  const cx = (process.env.GOOGLE_CSE_ID ?? process.env.GOOGLE_CSE_CX ?? "").trim();
  if (!key || !cx) return null;
  return { key, cx };
}

export function googleConfigured(): boolean {
  return googleCredentials() !== null;
}

async function searchGoogle(query: string, count: number): Promise<RawHit[]> {
  const credentials = googleCredentials();
  if (!credentials) return [];
  const params = new URLSearchParams({
    key: credentials.key,
    cx: credentials.cx,
    q: query,
    searchType: "image",
    num: String(Math.min(10, Math.max(1, count))),
    safe: "off",
    imgSize: "medium",
  });
  const response = await fetch(`https://www.googleapis.com/customsearch/v1?${params.toString()}`, {
    signal: AbortSignal.timeout(9000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Google image search returned ${response.status}.`);
  const body = (await response.json()) as {
    items?: {
      title?: string;
      link?: string;
      displayLink?: string;
      image?: { contextLink?: string; thumbnailLink?: string };
    }[];
  };
  return (body.items ?? [])
    .map((item): RawHit | null => {
      const imageUrl = item.link?.trim() ?? "";
      if (!isUsableImageUrl(imageUrl)) return null;
      const domain = (item.displayLink ?? domainOf(imageUrl)).replace(/^www\./, "");
      return {
        imageUrl,
        thumbnailUrl: item.image?.thumbnailLink?.trim() || imageUrl,
        title: item.title?.trim() || domain,
        sourceUrl: item.image?.contextLink?.trim() || null,
        domain,
      };
    })
    .filter((hit): hit is RawHit => hit !== null);
}

function unescapeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

async function searchBing(query: string, count: number): Promise<RawHit[]> {
  const params = new URLSearchParams({
    q: query,
    first: "1",
    count: String(Math.min(35, Math.max(10, count * 2))),
    mkt: "en-US",
    adlt: "off",
  });
  const response = await fetch(`https://www.bing.com/images/async?${params.toString()}`, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
      Accept: "text/html,application/xhtml+xml",
    },
    signal: AbortSignal.timeout(9000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`The image index returned ${response.status}.`);
  const html = await response.text();
  const hits: RawHit[] = [];

  for (const match of html.matchAll(/m="(\{&quot;[\s\S]*?&quot;\})"/g)) {
    let payload: { murl?: string; turl?: string; purl?: string; t?: string };
    try {
      payload = JSON.parse(unescapeEntities(match[1])) as typeof payload;
    } catch {
      continue;
    }
    const imageUrl = payload.murl?.trim() ?? "";
    if (!isUsableImageUrl(imageUrl)) continue;
    hits.push({
      imageUrl,
      thumbnailUrl: payload.turl?.trim() || imageUrl,
      title: payload.t?.trim() || domainOf(imageUrl),
      sourceUrl: payload.purl?.trim() || null,
      domain: domainOf(payload.purl || imageUrl),
    });
  }
  return hits;
}

type WebSearchOutcome = ProviderResult & { error?: string };

/**
 * Runs the configured provider, falling back to the keyless one when Google
 * credentials exist but Google itself refuses the call.
 */
export async function searchWebImages(query: string, limit: number): Promise<WebSearchOutcome> {
  const wanted = googleConfigured() ? "google" : "bing";
  const problems: string[] = [];

  if (wanted === "google") {
    try {
      const hits = await searchGoogle(query, limit);
      if (hits.length > 0) {
        return { provider: "google", hits, notes: "Results from Google image search." };
      }
      problems.push("Google returned no images for this query.");
    } catch (error) {
      problems.push(error instanceof Error ? error.message : "Google image search failed.");
    }
  }

  try {
    const hits = await searchBing(query, limit);
    if (hits.length === 0) {
      problems.push("The image index returned no matches for this description.");
    }
    return {
      provider: "bing",
      hits,
      notes: problems.length > 0 ? problems.join(" ") : "Results from a public image index.",
    };
  } catch (error) {
    problems.push(error instanceof Error ? error.message : "Image search failed.");
    return { provider: "bing", hits: [], notes: problems.join(" ") };
  }
}

const LOGO_PENALTY = 22;
const RETAIL_BONUS = 9;

export function rankCandidates(
  hits: RawHit[],
  description: { name: string; brand?: string | null; packSize?: number | null },
  limit: number
): ImageSearchCandidate[] {
  const nameTokens = tokenize(description.name);
  const brandTokens = tokenize(description.brand ?? "");
  const packTokens = new Set<string>(
    description.name
      .toLowerCase()
      .match(/\d+(?:\.\d+)?\s?(?:g|kg|ml|l|cl|oz|lb|pcs|pack|x)\b/g)
      ?.map((t) => t.replace(/\s+/g, "")) ?? []
  );

  const seen = new Set<string>();
  const ranked: ImageSearchCandidate[] = [];

  for (const hit of hits) {
    const key = `${hit.domain}${fileNameTokens(hit.imageUrl)}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const combined = tokenize(`${hit.title} ${fileNameTokens(hit.imageUrl)} ${hit.domain}`);
    const titleScore = overlapScore(nameTokens, combined);
    const brandScore = brandTokens.size === 0 ? titleScore : overlapScore(brandTokens, combined);
    const packScore =
      packTokens.size === 0
        ? null
        : Array.from(packTokens).filter((token) => combined.has(token)).length / packTokens.size;

    const parts: { score: number; weight: number }[] = [
      { score: titleScore, weight: 0.7 },
      { score: brandScore, weight: brandTokens.size === 0 ? 0 : 0.2 },
      { score: packScore ?? 0, weight: packScore === null ? 0 : 0.1 },
    ];
    const weight = parts.reduce((sum, part) => sum + part.weight, 0);
    const base = weight === 0 ? 0 : parts.reduce((sum, part) => sum + part.score * part.weight, 0) / weight;

    const retail = RETAIL_DOMAINS.some((token) => hit.domain.toLowerCase().includes(token));
    const logo = LOGO_PATTERN.test(`${hit.title} ${hit.imageUrl}`);
    const confidence = Math.max(
      3,
      Math.min(99, Math.round(base * 100) + (retail ? RETAIL_BONUS : 0) - (logo ? LOGO_PENALTY : 0))
    );

    const reasons: string[] = [];
    if (nameTokens.size > 0) {
      const matched = Array.from(nameTokens).filter((token) => combined.has(token));
      reasons.push(
        matched.length > 0
          ? `Matches ${matched.slice(0, 4).join(", ")}`
          : "No words from the item name in this result"
      );
    }
    if (brandTokens.size > 0 && Array.from(brandTokens).some((token) => combined.has(token))) {
      reasons.push("Brand present");
    }
    if (packScore !== null && packScore > 0) reasons.push("Pack size present");
    if (retail) reasons.push("Retail product source");
    if (logo) reasons.push("Looks like a logo or artwork");

    ranked.push({
      id: `${hit.domain}-${fileNameTokens(hit.imageUrl) || hit.imageUrl.slice(-24)}`.replace(/\s+/g, ""),
      imageUrl: hit.imageUrl,
      thumbnailUrl: hit.thumbnailUrl,
      title: hit.title,
      sourceUrl: hit.sourceUrl,
      domain: hit.domain,
      confidence,
      reasons,
    });
  }

  ranked.sort((a, b) => b.confidence - a.confidence);
  return ranked.slice(0, limit);
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const cache = new Map<string, { expires: number; value: ImageSearchCandidate[]; provider: ImageProvider; notes: string }>();

export function readCachedSearch(key: string) {
  const entry = cache.get(key);
  if (!entry || entry.expires <= Date.now()) return null;
  return { candidates: entry.value, provider: entry.provider, notes: entry.notes };
}

export function writeCachedSearch(
  key: string,
  value: ImageSearchCandidate[],
  provider: ImageProvider,
  notes: string
) {
  cache.set(key, { expires: Date.now() + CACHE_TTL_MS, value, provider, notes });
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}
