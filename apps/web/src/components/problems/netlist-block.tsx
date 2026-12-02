import { cx } from "@/utils/cx";

/** Line tone for a SPICE netlist: comments dim, dot-commands in the signal color. */
function tone(line: string): string {
  const t = line.trimStart();
  if (t.startsWith("*")) return "text-text-tertiary";
  if (t.startsWith(".")) return "text-signal";
  return "text-text-primary";
}

/**
 * A netlist in a scrollable monospace block. Focusable so keyboard users can
 * scroll long lines; netlists stay left-to-right in any page direction.
 */
export function NetlistBlock({ text, label, className }: { text: string; label: string; className?: string }) {
  const lines = text.replace(/\n+$/, "").split("\n");
  return (
    <pre
      tabIndex={0}
      dir="ltr"
      aria-label={label}
      className={cx(
        "overflow-x-auto rounded-2xl border border-border-button-default bg-background-secondary-default p-4",
        "font-mono text-body-2-regular outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
        className,
      )}
    >
      <code>
        {lines.map((line, i) => (
          <span key={i} className={cx("block", tone(line))}>
            {line || " "}
          </span>
        ))}
      </code>
    </pre>
  );
}
