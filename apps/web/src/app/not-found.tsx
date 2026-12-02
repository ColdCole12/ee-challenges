import { NavButton } from "@/components/site/nav-button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
      <p className="font-mono text-caption-1-medium uppercase tracking-widest text-signal">404 · open circuit</p>
      <h1 className="mt-2 text-display-4-semibold text-text-primary">Nothing connected here.</h1>
      <p className="mt-3 text-headline-regular text-text-secondary">The page you asked for doesn&apos;t exist or has moved.</p>
      <div className="mt-8">
        <NavButton href="/problems">Browse problems</NavButton>
      </div>
    </div>
  );
}
