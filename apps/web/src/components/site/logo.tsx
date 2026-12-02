import Link from "next/link";
import { SITE } from "@repo/core/site";
import { cx } from "@/utils/cx";

/** Mark: a resistor zig-zag running into a probe dot, inside a rounded tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cx("size-7", className)}>
      <rect x="1" y="1" width="30" height="30" rx="9" className="fill-signal-muted stroke-signal/40" strokeWidth="1" />
      <path
        d="M5 18h4l2-5 3 9 3-9 3 9 2-4h2"
        fill="none"
        className="stroke-signal"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="26" cy="18" r="2.25" className="fill-signal" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cx(
        "inline-flex items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
        className,
      )}
    >
      <LogoMark />
      <span className="text-headline-semibold text-text-primary">{SITE.name}</span>
    </Link>
  );
}
