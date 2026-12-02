import { DIFFICULTY_LABELS } from "@/lib/format";
import { cx } from "@/utils/cx";

/** Five short bars, filled up to the difficulty, with the word beside them. */
export function DifficultyMeter({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <span className="flex items-end gap-0.5" aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className={cx("w-1 rounded-full", n <= value ? "bg-signal" : "bg-background-tertiary-default")}
            style={{ height: `${6 + n * 2}px` }}
          />
        ))}
      </span>
      <span className="text-caption-1-medium text-text-secondary">
        <span className="sr-only">Difficulty </span>
        {DIFFICULTY_LABELS[value] ?? value}
        <span className="sr-only">, {value} of 5</span>
      </span>
    </span>
  );
}
