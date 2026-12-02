/**
 * Faint PCB-style traces for the hero. Decorative only: hidden from assistive
 * tech, no motion. Paths are drawn on a 1200×400 board and scale to fit.
 */
export function HeroTraces() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 400"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 size-full text-signal opacity-[0.35]"
    >
      <defs>
        <linearGradient id="trace-fade" x1="0" x2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="0.25" stopColor="currentColor" stopOpacity="0.55" />
          <stop offset="0.75" stopColor="currentColor" stopOpacity="0.55" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#trace-fade)" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
        <path d="M0 96h220l32 32h180l24-24h160" />
        <path d="M1200 72H980l-40 40H800" />
        <path d="M0 312h140l40-40h220l28 28h120" />
        <path d="M1200 300h-180l-36 36H820l-24-24h-90" />
        <path d="M1200 196h-120l-24 24h-96" />
      </g>
      <g className="fill-current" fillOpacity="0.5">
        <circle cx="616" cy="104" r="3.5" />
        <circle cx="800" cy="112" r="3.5" />
        <circle cx="548" cy="300" r="3.5" />
        <circle cx="706" cy="312" r="3.5" />
        <circle cx="960" cy="220" r="3.5" />
      </g>
    </svg>
  );
}
