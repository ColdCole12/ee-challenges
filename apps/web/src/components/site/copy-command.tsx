"use client";

import { useEffect, useState } from "react";
import { RiCheckLine, RiFileCopyLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { cx } from "@/utils/cx";

/**
 * A line meant to be pasted somewhere else (an agent's prompt, a terminal),
 * shown in monospace with a copy button that confirms in place.
 */
export function CopyCommand({ text, label, className }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Clipboard blocked (permissions, insecure origin): the text stays selectable.
    }
  };

  return (
    <div
      className={cx(
        "flex items-center gap-2 rounded-2xl border border-border-button-default bg-background-secondary-default py-1.5 ps-4 pe-1.5",
        className,
      )}
    >
      <code dir="ltr" className="min-w-0 flex-1 font-mono text-body-2-regular break-all text-text-primary select-all">
        {text}
      </code>
      <Button
        variant="secondary"
        size="small"
        leadingIcon={copied ? RiCheckLine : RiFileCopyLine}
        onClick={copy}
        aria-label={copied ? "Copied" : label}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </div>
  );
}
