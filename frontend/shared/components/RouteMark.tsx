/** Wasla's fallback brand mark — two stops joined by a route — used until a logo is uploaded. */
export function RouteMark({ size = 22, className }: Readonly<{ size?: number; className?: string }>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M6 18C6 10 18 14 18 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="6" cy="18" r="2.6" fill="currentColor" />
      <circle cx="18" cy="6" r="2.6" fill="currentColor" />
    </svg>
  );
}
