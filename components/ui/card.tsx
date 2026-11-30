import type { HTMLAttributes } from "react";

/** White card on the cloud canvas: 12px radius, 1px border, no heavy shadow (HELM-DESIGN.md §7). */
export function Card({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-[var(--radius-card)] border border-line bg-white ${className}`} {...rest} />;
}

type Tone = "neutral" | "info" | "success" | "idea" | "reflection" | "danger";
const TONE: Record<Tone, string> = {
  neutral: "bg-surface-muted text-navy",
  info: "bg-primary-soft text-primary-hover",
  success: "bg-success-bg text-success",
  idea: "bg-idea-bg text-idea",
  reflection: "bg-reflection-bg text-reflection",
  danger: "bg-danger-bg text-danger",
};

/** Status chip: pale semantic background, darker text. Always carries a text label. */
export function Chip({ tone = "neutral", className = "", ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium leading-5 ${TONE[tone]} ${className}`} {...rest} />;
}
