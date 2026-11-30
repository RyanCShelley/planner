"use client";

/** Segmented control: a quiet track with a white, raised selected segment. */
export function Segmented<T extends string>({ value, options, onChange, label, className = "", full = false }: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
  full?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={`inline-flex shrink-0 rounded-[10px] bg-surface-muted p-1 ${full ? "w-full" : ""} ${className}`}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`min-h-9 rounded-[var(--radius-control)] px-3 text-[13px] font-medium text-muted transition-colors hover:text-navy aria-pressed:bg-white aria-pressed:text-navy aria-pressed:shadow-[0_1px_2px_rgba(11,36,54,0.08)] ${full ? "flex-1" : ""}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
