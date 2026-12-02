import type { ReactNode } from "react";

/** Title block shared by inner pages. */
export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="max-w-3xl">
      {eyebrow && <p className="font-mono text-caption-1-medium uppercase tracking-widest text-signal">{eyebrow}</p>}
      <h1 className="mt-2 text-display-4-semibold text-text-primary text-balance">{title}</h1>
      {children && <div className="mt-3 text-headline-regular text-text-secondary text-pretty">{children}</div>}
    </div>
  );
}

/** Placeholder panel for pages whose content lands in a later build phase. */
export function ComingSoon({ phase, children }: { phase: number; children: ReactNode }) {
  return (
    <div className="glass mt-10 rounded-2xl p-8">
      <p className="font-mono text-caption-1-medium uppercase tracking-widest text-text-tertiary">Arrives in phase {phase}</p>
      <div className="mt-2 max-w-2xl text-body-regular text-text-secondary">{children}</div>
    </div>
  );
}
