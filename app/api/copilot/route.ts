import { NextResponse } from "next/server";
import {
  analyzeRisks,
  calcBundleBreakSuggestions,
  calcCompetitorStats,
  calcMarginPct,
  findDuplicateBarcodes,
  formatMoney,
} from "@/lib/retail-math";
import { buildCopilotContext, describeRecord } from "@/lib/copilot-context";
import { Item, ModuleName } from "@/lib/types";

type CopilotRequest = {
  query: string;
  items: Item[];
};

type Highlight = { title: string; barcode: string; detail: string };

type CopilotAnswer = {
  answer: string;
  suggestedModule: ModuleName;
  highlights: Highlight[];
};

const MODULES: ModuleName[] = [
  "Overview",
  "AI Workspace",
  "Item Master",
  "Item Fixer",
  "Repricer",
  "Risk Analyser",
  "Order Creator",
  "Promotion Hub",
  "Reports",
  "Approvals",
  "Administration",
];

const SYSTEM_PROMPT = `You are STOX Copilot for the Al Madina grocery retail team.

You receive FACTS: a JSON digest computed by a deterministic engine from the loaded item master.
It contains aggregates (itemCount, avgGpPct, inventoryValue, dailyRevenue, risk totals, category
summaries, duplicate groups, bundle-break candidates, competitor gaps, replenishment needs), a
list of topRisks, and a list of records (candidate items with real ids).

Hard rules:
- Use ONLY numbers, names and ids that appear in FACTS. Never invent a price, cost, margin, count,
  supplier or barcode. If FACTS cannot answer the question, say exactly what data is missing.
- All money is AED.
- Answer in 2-5 concise sentences with the decisive numbers.
- highlightIds: choose up to 8 ids from FACTS.records that best support the answer. Use [] if none.
- suggestedModule: pick the single module where the user should act.

Return only JSON matching:
{"answer": string, "suggestedModule": string, "highlightIds": string[]}`;

/** Deterministic answers: the zero-configuration path and the LLM fallback. */
function deterministicAnswer(query: string, items: Item[]): CopilotAnswer {
  const q = query.toLowerCase();
  const risks = analyzeRisks(items, 10);
  const bundleBreaks = calcBundleBreakSuggestions(items);
  const dupBarcodes = findDuplicateBarcodes(items);

  if (q.includes("below cost") || q.includes("loss") || q.includes("negative gp")) {
    const below = risks.filter((r) => r.type === "Selling Below Cost");
    return {
      answer:
        below.length === 0
          ? "No items are currently selling below cost."
          : `Found ${below.length} item(s) selling below unit cost. Immediate repricing or cost verification is recommended.`,
      suggestedModule: "Repricer",
      highlights: below.slice(0, 8).map((r) => ({
        title: r.item.name,
        barcode: r.item.barcode,
        detail: r.evidence,
      })),
    };
  }

  if (q.includes("bundle") || q.includes("negative stock") || q.includes("outer")) {
    const negative = items.filter((i) => (i.stock ?? 0) < 0);
    return {
      answer:
        bundleBreaks.length > 0
          ? `Found ${negative.length} negative-stock item(s). ${bundleBreaks.length} can be resolved immediately using Bundle Break Intelligence by converting outer stock to PCS.`
          : `Found ${negative.length} negative-stock item(s), with no available outer-pack stock to break automatically.`,
      suggestedModule: "Item Fixer",
      highlights:
        bundleBreaks.length > 0
          ? bundleBreaks.slice(0, 8).map((b) => ({
              title: b.item.name,
              barcode: b.item.barcode,
              detail: `Break ${b.bundlesToBreak} outer(s) -> +${b.piecesAdded} PCS (New PCS stock: ${b.resultingPcsStock})`,
            }))
          : negative.slice(0, 8).map((i) => ({
              title: i.name,
              barcode: i.barcode,
              detail: `Stock: ${i.stock}`,
            })),
    };
  }

  if (
    q.includes("competitor") ||
    q.includes("nesto") ||
    q.includes("viva") ||
    q.includes("lulu") ||
    q.includes("carrefour")
  ) {
    const overPriced = items
      .map((i) => ({ item: i, stats: calcCompetitorStats(i) }))
      .filter((x) => x.stats.gapPct !== null && x.stats.gapPct > 0)
      .sort((a, b) => (b.stats.gapPct ?? 0) - (a.stats.gapPct ?? 0));

    return {
      answer:
        overPriced.length === 0
          ? "No items are currently priced above observed competitor minimums."
          : `${overPriced.length} item(s) are priced higher than the lowest observed competitor price (Nesto/Viva/Lulu/Carrefour).`,
      suggestedModule: "Repricer",
      highlights: overPriced.slice(0, 8).map((x) => ({
        title: x.item.name,
        barcode: x.item.barcode,
        detail: `Our price ${formatMoney(x.item.price)} vs ${x.stats.minCompetitor} ${formatMoney(x.stats.min)} (+${x.stats.gapPct?.toFixed(1)}%)`,
      })),
    };
  }

  if (q.includes("duplicate")) {
    return {
      answer: `Detected ${dupBarcodes.size} duplicate barcode group(s) across ${items.length} loaded records.`,
      suggestedModule: "Item Fixer",
      highlights: Array.from(dupBarcodes.entries())
        .slice(0, 8)
        .map(([barcode, group]) => ({
          title: group[0].name,
          barcode,
          detail: `${group.length} records share this barcode`,
        })),
    };
  }

  if (q.includes("expiry") || q.includes("wastage") || q.includes("overstock")) {
    const expiry = risks.filter((r) => r.category === "Expiry & Wastage");
    return {
      answer: `Identified ${expiry.length} expiry & wastage risk(s) (near-expiry inventory or >60 days overstock).`,
      suggestedModule: "Promotion Hub",
      highlights: expiry.slice(0, 8).map((r) => ({
        title: r.item.name,
        barcode: r.item.barcode,
        detail: r.evidence,
      })),
    };
  }

  if (
    q.includes("order") ||
    q.includes("reorder") ||
    q.includes("stockout") ||
    q.includes("low stock")
  ) {
    const lowCover = items
      .filter((i) => (i.dailySales ?? 0) > 0 && (i.stock ?? 0) / (i.dailySales ?? 1) < 5)
      .slice(0, 8);
    return {
      answer: `Found ${lowCover.length} active item(s) with less than 5 days of stock cover.`,
      suggestedModule: "Order Creator",
      highlights: lowCover.map((i) => ({
        title: i.name,
        barcode: i.barcode,
        detail: `Stock: ${i.stock ?? 0} | Daily sales: ${i.dailySales} | Cover: ${((i.stock ?? 0) / (i.dailySales ?? 1)).toFixed(1)}d`,
      })),
    };
  }

  const critical = risks.filter((r) => r.severity === "Critical").length;
  const avgGpList = items
    .map((i) => calcMarginPct(i.cost, i.price))
    .filter((v): v is number => v !== null);
  const avgGp =
    avgGpList.length > 0 ? avgGpList.reduce((a, b) => a + b, 0) / avgGpList.length : null;

  return {
    answer: `Grounded summary across ${items.length} products: ${risks.length} total risk alerts (${critical} Critical), ${dupBarcodes.size} duplicate barcode group(s), ${bundleBreaks.length} bundle-break candidate(s), and average GP of ${avgGp !== null ? `${avgGp.toFixed(1)}%` : "N/A"}.`,
    suggestedModule: "Risk Analyser",
    highlights: risks.slice(0, 6).map((r) => ({
      title: `${r.severity}: ${r.type} — ${r.item.name}`,
      barcode: r.item.barcode,
      detail: r.evidence,
    })),
  };
}

/** Call an OpenAI-compatible Chat Completions endpoint with the grounded digest. */
async function askModel(query: string, items: Item[], apiKey: string): Promise<CopilotAnswer> {
  const baseUrl = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = (process.env.OPENAI_MODEL ?? "gpt-4o-mini").trim();
  const { facts, records } = buildCopilotContext(items);

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 700,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: `FACTS:\n${JSON.stringify({ ...facts, records })}\n\nQUESTION: ${query}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Model request failed (${response.status}): ${text.slice(0, 200)}`);
  }

  const payload = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("Model returned no content.");

  const parsed = JSON.parse(content) as {
    answer?: unknown;
    suggestedModule?: unknown;
    highlightIds?: unknown;
  };
  const answer = typeof parsed.answer === "string" ? parsed.answer.trim() : "";
  if (!answer) throw new Error("Model returned an empty answer.");

  const suggestedModule = MODULES.includes(parsed.suggestedModule as ModuleName)
    ? (parsed.suggestedModule as ModuleName)
    : "Risk Analyser";

  const byId = new Map(records.map((r) => [r.id, r]));
  const ids = Array.isArray(parsed.highlightIds)
    ? parsed.highlightIds.filter((id): id is string => typeof id === "string")
    : [];

  const highlights: Highlight[] = [];
  for (const id of ids.slice(0, 8)) {
    const record = byId.get(id);
    if (!record) continue;
    highlights.push({
      title: record.name,
      barcode: record.barcode,
      detail: describeRecord(record),
    });
  }

  return { answer, suggestedModule, highlights };
}

export async function POST(req: Request) {
  let body: CopilotRequest;
  try {
    body = (await req.json()) as CopilotRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const query = (body.query ?? "").trim();
  const items = Array.isArray(body.items) ? body.items : [];

  if (!query) {
    return NextResponse.json({ error: "Query is required." }, { status: 400 });
  }
  if (items.length === 0) {
    return NextResponse.json({
      answer:
        "No product records are loaded yet. Import an Item Master CSV or load the sample dataset first so I can inspect real records.",
      suggestedModule: "Overview" as ModuleName,
      highlights: [],
      engine: "deterministic",
    });
  }

  const apiKey = (process.env.OPENAI_API_KEY ?? "").trim();
  if (apiKey) {
    try {
      const grounded = await askModel(query, items, apiKey);
      return NextResponse.json({ ...grounded, engine: "llm" });
    } catch (error) {
      console.warn(
        "Copilot model call failed, using deterministic answers:",
        error instanceof Error ? error.message : error
      );
    }
  }

  return NextResponse.json({ ...deterministicAnswer(query, items), engine: "deterministic" });
}
