"use client";

// AI model picker (Part 3, C5): pick which Vercel AI Gateway model Ask Helm uses.

import { useEffect, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { saveUserSettings, useUserSettings } from "@/lib/data";
import { fetchAiModels } from "@/lib/integrations";
import type { AiModelOption } from "@/lib/types";

const FALLBACK_MODELS: AiModelOption[] = [
  { id: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet 4.5", provider: "Anthropic", note: "Balanced speed and planning quality (recommended)" },
  { id: "anthropic/claude-opus-4.5", label: "Claude Opus 4.5", provider: "Anthropic", note: "Deepest reasoning for complex replans and reflection" },
  { id: "anthropic/claude-haiku-4.5", label: "Claude Haiku 4.5", provider: "Anthropic", note: "Fastest responses for quick task capture" },
  { id: "openai/gpt-5", label: "GPT-5", provider: "OpenAI", note: "Strong general planning and synthesis" },
  { id: "openai/gpt-4o-mini", label: "GPT-4o mini", provider: "OpenAI", note: "Lightweight and fast" },
  { id: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro", provider: "Google", note: "Long-context reasoning across tasks and notes" },
  { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "Google", note: "Quick everyday assistant" },
];

export function AiModelSettings() {
  const settings = useUserSettings();
  const [models, setModels] = useState<AiModelOption[]>(FALLBACK_MODELS);
  const [defaultModel, setDefaultModel] = useState("anthropic/claude-sonnet-4.5");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let live = true;
    fetchAiModels()
      .then((res) => {
        if (!live) return;
        if (res.models?.length) setModels(res.models);
        if (res.default_model) setDefaultModel(res.default_model);
      })
      .catch(() => {
        // Keep curated fallback list if API is offline.
      });
    return () => {
      live = false;
    };
  }, []);

  const activeId = settings?.ai_model || defaultModel;

  async function pick(id: string) {
    if (savingId || id === activeId) return;
    setSavingId(id);
    setSaved(false);
    try {
      const ok = await saveUserSettings({ ai_model: id });
      if (ok) setSaved(true);
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section aria-labelledby="ai-model-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="max-w-xl">
          <h2 id="ai-model-heading" className="flex items-center gap-2 text-base font-semibold text-navy">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            AI model
          </h2>
          <p className="mt-0.5 text-[13px] leading-5 text-muted">
            Choose which model Ask Helm uses on your Vercel AI Gateway key.
          </p>
        </div>
        {saved && <span role="status" className="text-xs font-medium text-success">Saved</span>}
      </div>

      <Card className="divide-y divide-line overflow-hidden p-0">
        {models.map((m) => {
          const selected = m.id === activeId;
          const busy = savingId === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!!savingId}
              onClick={() => void pick(m.id)}
              className={`flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                selected ? "bg-primary-soft/60" : "bg-white hover:bg-bg"
              }`}
            >
              <span
                className={`grid size-5 shrink-0 place-items-center rounded-full border ${
                  selected ? "border-primary bg-primary text-white" : "border-line-strong bg-white"
                }`}
              >
                {selected && <Check className="size-3" strokeWidth={3} aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-navy">{m.label}</span>
                  <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted">
                    {m.provider}
                  </span>
                  {m.id === defaultModel && (
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">
                      Default
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-xs text-muted">{m.note}</span>
              </span>
              {busy && <span className="shrink-0 text-xs font-medium text-primary">Saving…</span>}
            </button>
          );
        })}
      </Card>
    </section>
  );
}
