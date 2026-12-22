/** The compass wheel: Helm's mark inside the app (Ryan, 2026-12-22). The sailor stays on the home-screen icon and sign-in. */
export function HelmCompass({ className = "size-[18px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.2375} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="9" cy="9" r="6.75" />
      <path d="M9 1.5V4.5M9 13.5V16.5M1.5 9H4.5M13.5 9H16.5M12 6L10.5 10.5L6 12L7.5 7.5L12 6Z" />
    </svg>
  );
}

/** The mark in its blue circle with the name, for the menu and page headers. */
export function HelmWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-white"><HelmCompass /></span>
      <span className="text-[19px] font-bold tracking-[-0.02em] text-navy">Helm</span>
    </span>
  );
}
