import Link from "next/link";
import { RiCheckboxCircleLine, RiDiceLine } from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { DifficultyMeter } from "@/components/problems/difficulty-meter";
import { ORIGIN_LABELS, TAG_LABELS } from "@/lib/format";
import type { ProblemSummary } from "@/lib/problems";
import { cx } from "@/utils/cx";

/** Gallery card. The whole card is one link; its accessible name is the title. */
export function ProblemCard({ problem, className }: { problem: ProblemSummary; className?: string }) {
  return (
    <Link
      href={`/problems/${problem.slug}`}
      aria-labelledby={`card-${problem.slug}`}
      className={cx(
        "glass group flex flex-col rounded-3xl p-6 outline-none",
        "transition-[border-color,transform,box-shadow] duration-200 ease-out",
        "hover:-translate-y-0.5 hover:border-signal/40 hover:shadow-lg",
        "focus-visible:ring-2 focus-visible:ring-border-focus-ring",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Chip variant="caption" color={problem.origin === "open" ? "cyan" : "soft"}>
          {ORIGIN_LABELS[problem.origin]}
        </Chip>
        <DifficultyMeter value={problem.difficulty} />
      </div>

      <h2 id={`card-${problem.slug}`} className="mt-4 text-headline-semibold text-text-primary text-balance group-hover:text-signal">
        {problem.title}
      </h2>
      <p className="mt-2 line-clamp-3 text-body-regular text-text-secondary text-pretty">{problem.summary}</p>

      <div className="mt-auto pt-5">
        <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
          {problem.tags.map((t) => (
            <li key={t}>
              <Chip variant="caption" color="neutral">
                {TAG_LABELS[t]}
              </Chip>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex items-center gap-3 font-mono text-caption-1-regular text-text-tertiary tabular">
          <span>v{problem.version}</span>
          <span aria-hidden>·</span>
          <span>{problem.publishedLabel}</span>
          {problem.monteCarlo && (
            <>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1">
                <RiDiceLine aria-hidden className="size-3.5" />
                Monte Carlo
              </span>
            </>
          )}
          <span className="ms-auto inline-flex items-center gap-1">
            <RiCheckboxCircleLine aria-hidden className="size-3.5" />
            {problem.solvers === 0 ? "Unsolved" : `${problem.solvers} solved`}
          </span>
        </p>
      </div>
    </Link>
  );
}
