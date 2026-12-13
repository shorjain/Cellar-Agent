// Cellar Agent logo: an arched cellar door with a bottle inside, and the spaced wordmark.
export function LogoMark({ className = "h-9 w-9" }) {
  return (
    <svg viewBox="8 8 48 50" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 53V29C15 19.611 22.611 12 32 12C41.389 12 49 19.611 49 29V53" />
      <line x1="10" y1="53" x2="54" y2="53" />
      <path d="M30 22.5H34V29.2C34 31.6 38.2 33.4 38.2 38.2V53H25.8V38.2C25.8 33.4 30 31.6 30 29.2V22.5Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function Logo({ className = "" }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`} aria-label="Cellar Agent">
      <LogoMark className="h-9 w-9" />
      <span className="text-[15px] font-semibold tracking-[0.17em]">CELLAR AGENT</span>
    </span>
  );
}
