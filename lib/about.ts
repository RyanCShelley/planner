// About me text for other assistants. No runtime imports, so it unit-tests under node strip-types.

/** ChatGPT's two custom-instruction boxes; 1,500 characters each fits every plan. */
export const CHATGPT_MAX = 1500;

export type AboutTexts = { who?: string; matters?: string; work?: string; lately?: string; instructions?: string };

function fit(parts: (string | undefined)[], max: number): string {
  const text = parts.map((p) => (p ?? "").trim()).filter(Boolean).join("\n\n");
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("\n"));
  return (stop > max * 0.6 ? cut.slice(0, stop + 1) : cut).trimEnd() + "…";
}

/** "What should ChatGPT know about you" = who, what matters, lately; "How should it respond" = how I work + instructions. */
export function chatGptPack(t: AboutTexts): { about: string; respond: string } {
  return {
    about: fit([t.who, t.matters, t.lately && `Lately: ${t.lately}`], CHATGPT_MAX),
    respond: fit([t.work, t.instructions], CHATGPT_MAX),
  };
}

/** Rough count of what goes with each AI call in Helm: approved sections plus instructions. */
export const contextChars = (t: AboutTexts) =>
  [t.who, t.matters, t.work, t.lately, t.instructions].reduce((n, s) => n + (s?.trim().length ?? 0), 0);
