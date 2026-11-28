export function HelmMark({ className = "h-8 w-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 64" className={className} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round">
        <path d="M17 47 A33 33 0 0 1 83 47" />
        <path d="M50 14 V3 M26 24 L17 15 M74 24 L83 15 M17 47 H7 M83 47 H93" />
      </g>
      <g fill="currentColor">
        <circle cx="50" cy="5" r="4" />
        <circle cx="17" cy="15" r="4" />
        <circle cx="83" cy="15" r="4" />
        <path d="M50 24 L53 34 L63 37 L53 40 L50 50 L47 40 L37 37 L47 34 Z" />
        <path d="M0 53 C20 53 29 37 50 48 C69 38 82 53 100 53 C78 63 66 47 50 54 C31 46 19 62 0 53Z" />
        <path d="M20 59 C32 61 42 51 52 56 C68 51 77 61 86 59 C69 68 62 58 50 61 C39 58 32 67 20 59Z" />
      </g>
    </svg>
  );
}

export function WaveDivider({ className = "h-6 w-full" }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 20" preserveAspectRatio="none" className={className} aria-hidden="true">
      <path
        d="M4 12 Q 58 2, 110 11 T 216 9"
        fill="none"
        stroke="#B69B6C"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}

export function SidebarWaves() {
  return (
    <svg
      viewBox="0 0 248 64"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full opacity-35"
      aria-hidden="true"
    >
      <path d="M0 32 Q 62 12, 124 32 T 248 28 L248 64 L0 64 Z" fill="#1A3E54" />
      <path d="M0 46 Q 72 28, 144 46 T 248 42 L248 64 L0 64 Z" fill="#234F69" />
    </svg>
  );
}
