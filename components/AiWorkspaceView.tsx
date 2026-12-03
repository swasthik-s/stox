"use client";

import { useState } from "react";
import { Button, Card, Chip, Spinner, TextField, Input } from "@heroui/react";
import { ArrowRight, Send, Sparkles } from "lucide-react";
import { Item, ModuleName } from "@/lib/types";
import { PanelCard } from "@/components/ui";
import { fetchJson, describeApiError } from "@/lib/api-json";

type Highlight = {
  title: string;
  barcode: string;
  detail: string;
};

type CopilotMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  suggestedModule?: ModuleName;
  highlights?: Highlight[];
  engine?: "llm" | "deterministic";
};

type Props = {
  items: Item[];
  onNavigate: (module: ModuleName) => void;
};

const QUICK_PROMPTS = [
  "Give me an executive risk & margin summary",
  "Which items are selling below cost?",
  "Show negative stock items we can fix with Bundle Break",
  "Where are we priced higher than competitors (Nesto/Viva/Lulu)?",
  "Which items have less than 5 days of stock cover?",
  "Show expiry and overstock risks",
];

export function AiWorkspaceView({ items, onNavigate }: Props) {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "STOX AI Copilot is grounded in your loaded product records and deterministic calculation engines. Ask a cross-module question or pick a prompt below.",
    },
  ]);

  async function askCopilot(promptText: string) {
    const q = promptText.trim();
    if (!q || loading) return;

    const userMsg: CopilotMessage = { id: `u-${Date.now()}`, role: "user", text: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      type CopilotReply = {
        answer?: string;
        suggestedModule?: ModuleName;
        highlights?: Highlight[];
        engine?: string;
      };
      const data = await fetchJson<CopilotReply>(
        "/api/copilot",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: q, items }),
        },
        {
          unavailableMessage:
            "The Copilot runs on the STOX web service and is not part of the desktop bundle yet. Open STOX in the browser for AI answers.",
        }
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: data.answer ?? "No response.",
          suggestedModule: data.suggestedModule,
          highlights: data.highlights,
          engine: data.engine === "llm" ? "llm" : "deterministic",
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: describeApiError(error, "Could not reach the Copilot service."),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <PanelCard
      title="AI Workspace — Grounded Retail Copilot"
      description="Natural-language cross-module investigation grounded in deterministic calculations and loaded records. Never invents financial values."
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <Button key={p} variant="secondary" size="sm" onPress={() => askCopilot(p)} isDisabled={loading}>
            <Sparkles className="size-3.5" aria-hidden /> {p}
          </Button>
        ))}
      </div>

      <div className="mb-4 flex max-h-[520px] min-h-[200px] flex-col gap-3 overflow-y-auto rounded-xl border border-separator bg-surface-secondary p-4">
        {messages.map((m) => (
          <div
            key={m.id}
            className={
              m.role === "user"
                ? "max-w-[80%] self-end rounded-xl bg-accent px-3.5 py-2.5 text-accent-foreground"
                : "w-full rounded-xl border border-separator bg-surface px-3.5 py-2.5"
            }
          >
            <p className={`mb-1 text-[10px] font-bold uppercase tracking-[0.14em] ${m.role === "user" ? "opacity-70" : "text-muted"}`}>
              {m.role === "user" ? "YOU" : "STOX COPILOT"}
            </p>
            <p className="text-[13px] leading-relaxed">{m.text}</p>

            {m.highlights && m.highlights.length > 0 && (
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {m.highlights.map((h, idx) => (
                  <Card key={`${h.barcode}-${idx}`} variant="secondary" className="p-2.5">
                    <p className="truncate text-xs font-semibold text-foreground">{h.title}</p>
                    <p className="mono truncate text-[10px] text-muted">{h.barcode}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted">{h.detail}</p>
                  </Card>
                ))}
              </div>
            )}

            {m.engine && (
              <span className="mt-2.5 block">
                <Chip size="sm" variant="soft" color={m.engine === "llm" ? "accent" : "default"}>
                  {m.engine === "llm" ? "AI · grounded on records" : "Deterministic engine"}
                </Chip>
              </span>
            )}

            {m.suggestedModule && (
              <Button variant="secondary" size="sm" className="mt-2.5" onPress={() => onNavigate(m.suggestedModule!)}>
                Open {m.suggestedModule} <ArrowRight className="size-3.5" aria-hidden />
              </Button>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 self-start rounded-xl border border-separator bg-surface px-3.5 py-2.5 text-xs text-muted">
            <Spinner size="sm" /> Analysing grounded records…
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          askCopilot(input);
        }}
        className="flex gap-2"
      >
        <TextField aria-label="Ask STOX Copilot" className="flex-1" value={input} onChange={setInput}>
          <Input placeholder="Ask about margins, negative stock, bundle breaks, competitors, or replenishment…" />
        </TextField>
        <Button type="submit" isDisabled={loading || !input.trim()} isPending={loading}>
          <Send className="size-4" aria-hidden /> {loading ? "Analysing…" : "Ask Copilot"}
        </Button>
      </form>

      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted">
        <Chip size="sm" variant="soft" color="success">Grounded facts only</Chip>
        Set <span className="mono">OPENAI_API_KEY</span> for model-written answers; without it the
        built-in deterministic engine answers. No live iTrade writes.
      </p>
    </PanelCard>
  );
}
