/**
 * Helm logo. The main mark is the sailor at the wheel (2026-12-16); the vector wheel below is the small mark.
 * - "full": navy wheel and star, sunlight sun, ocean waves. For light backgrounds.
 * - "reversed": white wheel and star, same sun and waves. For navy backgrounds.
 * - "mono": one color (currentColor), for tiny sizes and monochrome contexts.
 * Do not add shadows, gradients or extra detail. Do not animate.
 */
type Variant = "full" | "reversed" | "mono";

const WHEEL = "M25 60 A35 35 0 0 1 95 60";
const SPOKES = "M60 25 V7 M35.3 35.3 L23 23 M84.7 35.3 L97 23 M25 60 H7 M95 60 H113";
const STAR = "M60 28.5 L62.7 37.3 L71.5 40 L62.7 42.7 L60 51.5 L57.3 42.7 L48.5 40 L57.3 37.3 Z";
const SUN = "M42.5 67 A17.5 17.5 0 0 1 77.5 67 Z";
const WAVE_BACK = "M44 67 C60 60.5 76 64.5 90 66.5 C101 68 109 64.5 117 58 C110 70.5 96 75 82 74 C68 73 56 67 44 67 Z";
const WAVE_FRONT = "M2 83 C22 66 46 63 68 70.5 C84 76 101 73 117 60.5 C107 79 86 89 64 85 C44 81 26 76 2 83 Z";

// The sailor-at-the-wheel mark (Ryan, 2026-12-16): navy on light, white on navy. It blurs below ~28px, so
// tiny spots (the Ask Helm button) use HelmSmallMark, and "mono" falls back to the wheel too.
const ART = { full: "/brand/sailor-mark.png", reversed: "/brand/sailor-mark-reversed.png" } as const;

export function HelmMark({ variant = "full", className = "h-8 w-auto", title }: { variant?: Variant; className?: string; title?: string }) {
  const a11y = title ? { role: "img" as const, "aria-label": title } : { "aria-hidden": true as const };
  if (variant === "mono") return <HelmSmallMark variant="mono" className={className} title={title} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={ART[variant]} alt={title ?? ""} {...(title ? {} : { "aria-hidden": true })} className={`aspect-[1062/1142] ${className}`} draggable={false} />;
}

/** The simple wheel mark, kept for tiny spots (the Ask Helm button) where the sailor would blur. */
export function HelmSmallMark({ variant = "full", className = "h-8 w-auto", title }: { variant?: Variant; className?: string; title?: string }) {
  const mono = variant === "mono";
  const wheel = mono ? "currentColor" : variant === "reversed" ? "#FFFFFF" : "var(--brand-navy, #0B2436)";
  const sun = mono ? "currentColor" : "var(--brand-sunlight, #F2C744)";
  const back = mono ? "currentColor" : "#5AA7E8";
  const front = mono ? "currentColor" : "var(--brand-ocean, #2474C6)";
  return (
    <svg viewBox="0 0 120 90" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <g fill="none" stroke={wheel} strokeLinecap="round">
        <path d={WHEEL} strokeWidth={10} />
        <path d={SPOKES} strokeWidth={10} />
      </g>
      <g fill={wheel}>
        <path d={STAR} />
      </g>
      <path d={SUN} fill={sun} opacity={mono ? 0.55 : 1} />
      <path d={WAVE_BACK} fill={back} opacity={mono ? 0.7 : 1} stroke={mono ? "none" : variant === "reversed" ? "var(--brand-navy, #0B2436)" : "#FFFFFF"} strokeWidth={2.5} paintOrder="stroke" />
      <path d={WAVE_FRONT} fill={front} stroke={mono ? "none" : variant === "reversed" ? "var(--brand-navy, #0B2436)" : "#FFFFFF"} strokeWidth={2.5} paintOrder="stroke" />
    </svg>
  );
}

/** Brand lockup: mark, thin divider, lowercase "helm." wordmark with an ocean dot. */
export function HelmLockup({ variant = "full", className = "h-9" }: { variant?: Exclude<Variant, "mono">; className?: string }) {
  const ink = variant === "reversed" ? "#FFFFFF" : "var(--brand-navy, #0B2436)";
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`} role="img" aria-label="Helm">
      <HelmMark variant={variant} className="h-full w-auto" />
      <span aria-hidden="true" className="h-[70%] w-px" style={{ background: ink, opacity: 0.35 }} />
      <span aria-hidden="true" className="text-[1.55em] font-bold leading-none tracking-[-0.04em]" style={{ color: ink }}>
        helm<span style={{ color: "var(--brand-ocean, #2474C6)" }}>.</span>
      </span>
    </span>
  );
}
