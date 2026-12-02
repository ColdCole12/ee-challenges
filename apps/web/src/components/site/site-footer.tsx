import Link from "next/link";
import { SITE } from "@repo/core/site";
import { LogoMark } from "./logo";
import { FOOTER_COLUMNS } from "./nav-config";

const linkClass =
  "rounded text-body-2-regular text-text-secondary outline-none transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-surface-glass-border">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <div className="flex items-center gap-2">
            <LogoMark className="size-6" />
            <span className="text-headline-semibold text-text-primary">{SITE.name}</span>
          </div>
          <p className="mt-3 text-body-2-regular text-text-secondary">{SITE.tagline}</p>
          <p className="mt-4 font-mono text-caption-1-regular text-text-tertiary">Graded by ngspice · times in UTC</p>
        </div>
        {FOOTER_COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">{col.title}</h2>
            <ul className="mt-3 space-y-2">
              {col.links.map((l) => (
                <li key={l.href}>
                  {l.external ? (
                    <a href={l.href} className={linkClass} target="_blank" rel="noreferrer">
                      {l.label}
                    </a>
                  ) : (
                    <Link href={l.href} className={linkClass}>
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}
