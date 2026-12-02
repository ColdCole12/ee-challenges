"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/utils/cx";
import { MAIN_NAV } from "./nav-config";

const linkClass =
  "rounded-lg px-3 py-1.5 text-body-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-border-focus-ring";

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Header links with the current section highlighted. Reads the URL, so render it inside Suspense. */
export function NavLinks({ onNavigate, vertical = false }: { onNavigate?: () => void; vertical?: boolean }) {
  const pathname = usePathname();
  return <NavList pathname={pathname} onNavigate={onNavigate} vertical={vertical} />;
}

/** Same links without an active state: the Suspense fallback and the no-URL render. */
export function NavList({
  pathname,
  onNavigate,
  vertical = false,
}: {
  pathname?: string;
  onNavigate?: () => void;
  vertical?: boolean;
}) {
  return (
    <ul className={cx("flex", vertical ? "flex-col gap-1" : "items-center gap-1")}>
      {MAIN_NAV.map((item) => {
        const active = pathname !== undefined && isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                linkClass,
                vertical && "block py-2.5",
                active ? "bg-signal-muted text-signal" : "text-text-secondary hover:bg-background-primary-hover hover:text-text-primary",
              )}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
