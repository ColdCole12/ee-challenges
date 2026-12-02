"use client";

import { RiCloseLine, RiMenuLine } from "@remixicon/react";
import { Suspense, useEffect, useId, useState } from "react";
import { NavLinks, NavList } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

/** Small-screen navigation: a disclosure panel under the header. */
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex size-9 items-center justify-center rounded-2lg text-text-secondary outline-none hover:bg-background-primary-hover hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring"
      >
        {open ? <RiCloseLine aria-hidden className="size-5" /> : <RiMenuLine aria-hidden className="size-5" />}
      </button>
      <div
        id={panelId}
        hidden={!open}
        // Opaque on purpose: the header's backdrop-filter makes it the backdrop root,
        // so a translucent panel here can't blur the page behind it.
        className="absolute inset-x-3 top-[calc(100%+0.5rem)] rounded-2xl border border-surface-glass-border bg-background-secondary-default p-3 shadow-lg"
      >
        <nav aria-label="Main">
          <Suspense fallback={<NavList vertical onNavigate={close} />}>
            <NavLinks vertical onNavigate={close} />
          </Suspense>
        </nav>
        <div className="mt-3 flex items-center justify-between border-t border-surface-glass-border pt-3">
          <span className="text-body-2-regular text-text-secondary">Theme</span>
          <ThemeToggle />
        </div>
      </div>
    </div>
  );
}
