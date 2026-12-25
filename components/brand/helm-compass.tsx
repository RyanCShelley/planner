/** The bolder compass wheel from Figma (Helm · Logo concept): designed to read crisply from 16px up to app-icon size. */
export function HelmCompass({ className = "size-[18px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 76 76" fill="none" className={className} aria-hidden="true">
      <path d="M38.75 4H37.25C35.8693 4 34.75 5.11929 34.75 6.5V12.5C34.75 13.8807 35.8693 15 37.25 15H38.75C40.1307 15 41.25 13.8807 41.25 12.5V6.5C41.25 5.11929 40.1307 4 38.75 4Z" fill="currentColor" />
      <path d="M69.5 34.75H63.5C62.1193 34.75 61 35.8693 61 37.25V38.75C61 40.1307 62.1193 41.25 63.5 41.25H69.5C70.8807 41.25 72 40.1307 72 38.75V37.25C72 35.8693 70.8807 34.75 69.5 34.75Z" fill="currentColor" />
      <path d="M38.75 61H37.25C35.8693 61 34.75 62.1193 34.75 63.5V69.5C34.75 70.8807 35.8693 72 37.25 72H38.75C40.1307 72 41.25 70.8807 41.25 69.5V63.5C41.25 62.1193 40.1307 61 38.75 61Z" fill="currentColor" />
      <path d="M12.5 34.75H6.5C5.11929 34.75 4 35.8693 4 37.25V38.75C4 40.1307 5.11929 41.25 6.5 41.25H12.5C13.8807 41.25 15 40.1307 15 38.75V37.25C15 35.8693 13.8807 34.75 12.5 34.75Z" fill="currentColor" />
      <path d="M60.84 27.83C63.2154 33.1652 63.648 39.1636 62.0628 44.7845C60.4776 50.4053 56.9746 55.2938 52.1616 58.6017C47.3486 61.9096 41.5295 63.4281 35.7139 62.8937C29.8983 62.3593 24.4533 59.8058 20.3237 55.6762C16.1941 51.5467 13.6406 46.1017 13.1063 40.2861C12.5719 34.4705 14.0904 28.6513 17.3983 23.8383C20.7062 19.0254 25.5947 15.5224 31.2155 13.9372C36.8363 12.3519 42.8348 12.7846 48.1699 15.16" stroke="currentColor" strokeWidth={6.5} />
      <path d="M62.5 13.5L43.6 43.6L25.1 50.9L32.4 32.4L62.5 13.5Z" fill="currentColor" />
    </svg>
  );
}

/** The mark in its blue circle with the name, for the menu and page headers. */
export function HelmWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-white">
        <HelmCompass className="size-5" />
      </span>
      <span className="text-[19px] font-bold tracking-[-0.02em] text-navy">helm.</span>
    </span>
  );
}
