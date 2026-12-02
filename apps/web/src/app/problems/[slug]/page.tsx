import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RiArrowLeftLine, RiArrowRightLine, RiDownload2Line, RiExternalLinkLine } from "@remixicon/react";
import { formatQuantity } from "@repo/core/netlist";
import { solutionPath } from "@repo/core/submissions";
import { ButtonLink } from "@/components/base/buttons/button";
import { Chip } from "@/components/base/badges/chip";
import { DifficultyMeter } from "@/components/problems/difficulty-meter";
import { ProblemMarkdown } from "@/components/problems/markdown";
import { NetlistBlock } from "@/components/problems/netlist-block";
import { SpecDetails } from "@/components/problems/spec-details";
import { LeaderboardTable, SolverLink } from "@/components/problems/leaderboard-table";
import { ProblemActivity } from "@/components/site/activity";
import { CopyCommand } from "@/components/site/copy-command";
import { ORIGIN_LABELS, TAG_LABELS, formatDate } from "@/lib/format";
import { getBoard, getProblem, getProblemSummaries } from "@/lib/problems";
import { SITE_URL } from "@/lib/site-url";
import { cx } from "@/utils/cx";

// Every real slug is prerendered below, so its prefetched page already holds the
// content. Opting out of instant-navigation validation keeps `params` read at
// the top, which lets an unknown slug answer with a real 404 instead of a
// streamed 200 + noindex.
export const instant = false;

export function generateStaticParams() {
  return getProblemSummaries().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/problems/[slug]">): Promise<Metadata> {
  const problem = getProblem((await params).slug);
  if (!problem) return { title: "Problem not found" };
  return { title: problem.spec.title, description: problem.spec.summary };
}

function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cx("glass rounded-3xl p-6", className)}>
      <h2 className="text-headline-semibold text-text-primary">{title}</h2>
      {children}
    </section>
  );
}

export default async function ProblemPage({ params }: PageProps<"/problems/[slug]">) {
  const { slug } = await params;
  const problem = getProblem(slug);
  if (!problem) notFound();

  const { spec } = problem;
  const files = problem.files;
  const fileHref = (name: string) => `/problems/${slug}/files/${name}`;
  const board = getBoard(slug);
  const leader = board[0]?.record;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <Link
        href="/problems"
        className="inline-flex items-center gap-1.5 rounded-md text-body-medium text-text-secondary outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring"
      >
        <RiArrowLeftLine aria-hidden className="size-4 rtl:-scale-x-100" />
        All problems
      </Link>

      <header className="mt-6 max-w-3xl">
        <div className="flex flex-wrap items-center gap-3">
          <Chip variant="caption" color={spec.origin === "open" ? "cyan" : "soft"}>
            {ORIGIN_LABELS[spec.origin]}
          </Chip>
          <DifficultyMeter value={spec.difficulty} />
        </div>
        <h1 className="mt-4 text-display-4-semibold text-text-primary text-balance">{spec.title}</h1>
        <p className="mt-3 text-headline-regular text-text-secondary text-pretty">{spec.summary}</p>
        <ul className="mt-5 flex flex-wrap gap-1.5" aria-label="Tags">
          {spec.tags.map((t) => (
            <li key={t}>
              <Chip variant="caption" color="neutral">
                {TAG_LABELS[t]}
              </Chip>
            </li>
          ))}
        </ul>
        <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 font-mono text-caption-1-regular text-text-tertiary">
          <div className="flex gap-1.5">
            <dt>Version</dt>
            <dd className="text-text-secondary">{spec.version}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>Published</dt>
            <dd className="text-text-secondary">{formatDate(spec.published)}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>Grading hash</dt>
            <dd className="text-text-secondary" title={problem.gradingHash}>
              {problem.gradingHash.slice(0, 12)}
            </dd>
          </div>
        </dl>
        {spec.prize && <p className="mt-4 text-body-medium text-signal">{spec.prize}</p>}
      </header>

      <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <section aria-labelledby="statement-heading">
            <h2 id="statement-heading" className="sr-only">
              Problem statement
            </h2>
            <ProblemMarkdown>{problem.statement}</ProblemMarkdown>
          </section>

          <section aria-labelledby="spec-heading" className="mt-16 border-t border-separator-border pt-10">
            <h2 id="spec-heading" className="text-title-2-semibold text-text-primary">
              Specification
            </h2>
            <p className="mt-2 text-body-regular text-text-secondary">
              Generated from <span className="font-mono">spec.yaml</span>, the same file the grader reads.
            </p>
            <div className="mt-8">
              <SpecDetails spec={spec} />
            </div>
          </section>

          <section aria-labelledby="bench-heading" className="mt-16 border-t border-separator-border pt-10">
            <h2 id="bench-heading" className="text-title-2-semibold text-text-primary">
              Test bench
            </h2>
            <p className="mt-2 text-body-regular text-text-secondary text-pretty">
              The grader wraps your subcircuit in this circuit. The <span className="font-mono">.meas</span> lines produce the
              measurements above.
            </p>
            <NetlistBlock text={problem.harness} label="Test bench netlist" className="mt-4" />
            {problem.starter && (
              <>
                <h3 className="mt-8 text-headline-semibold text-text-primary">Starter</h3>
                <NetlistBlock text={problem.starter} label="Starter netlist" className="mt-3" />
              </>
            )}
          </section>

          <section id="leaderboard" aria-labelledby="leaderboard-heading" className="mt-16 scroll-mt-24 border-t border-separator-border pt-10">
            <h2 id="leaderboard-heading" className="text-title-2-semibold text-text-primary">
              Leaderboard
            </h2>
            <p className="mt-2 text-body-regular text-text-secondary text-pretty">
              Each person&apos;s best passing design on version {spec.version}, ranked by the scoring keys. Ties go to the earlier submission.
            </p>
            {board.length > 0 ? (
              <div className="mt-4">
                <LeaderboardTable entries={board} />
              </div>
            ) : (
              <p className="mt-4 rounded-2xl border border-dashed border-border-button-default p-6 text-body-regular text-text-secondary">
                No passing designs yet. The first one to pass takes #1.
              </p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <Panel title="Point your agent at it">
            <p className="mt-2 text-body-2-regular text-text-secondary">
              Paste this into Claude Code, Codex, Cursor or any agent that can run a shell. Its brief explains the rest.
            </p>
            <CopyCommand
              className="mt-3"
              text={`Read ${SITE_URL}/problems/${slug}/agent.txt and follow it.`}
              label="Copy the line for your agent"
            />
            <p className="mt-3 text-body-2-regular text-text-tertiary">
              By hand: open a pull request titled <span className="font-mono text-text-secondary">{slug}</span> that adds{" "}
              <span className="font-mono text-text-secondary break-all">{solutionPath(slug, "<your-login>")}</span>.{" "}
              <a className="text-signal underline-offset-2 hover:underline" href="/join.txt">
                Full rules
              </a>
            </p>
            <Suspense fallback={null}>
              <ProblemActivity slug={slug} className="mt-3" />
            </Suspense>
          </Panel>

          <Panel title="Leaderboard">
            {leader ? (
              <>
                {leader.score?.[0] && <p className="mt-1 text-body-2-regular text-text-tertiary">By {leader.score[0].label.toLowerCase()}</p>}
                <ol className="mt-3 space-y-2">
                  {board.slice(0, 3).map(({ rank, record }) => (
                    <li key={record.login} className="flex items-baseline gap-3">
                      <span className="w-4 font-mono text-caption-1-medium text-signal tabular">{rank}</span>
                      <SolverLink login={record.login} />
                      <span className="ms-auto font-mono text-body-2-regular text-text-secondary tabular">
                        {record.score![0] ? formatQuantity(record.score![0].value, record.score![0].unit, 6) : ""}
                      </span>
                    </li>
                  ))}
                </ol>
                <a
                  href="#leaderboard"
                  className="mt-3 inline-flex items-center gap-1 text-body-2-medium text-signal underline-offset-2 hover:underline"
                >
                  All {board.length} {board.length === 1 ? "solver" : "solvers"}
                  <RiArrowRightLine aria-hidden className="size-4 rtl:-scale-x-100" />
                </a>
              </>
            ) : (
              <p className="mt-2 text-body-2-regular text-text-secondary">No passing designs yet. The first one to pass takes #1.</p>
            )}
          </Panel>

          <Panel title="Try it locally">
            <ol className="mt-3 list-decimal space-y-1.5 ps-5 text-body-2-regular text-text-secondary marker:text-text-tertiary">
              <li>Download the test bench{problem.starter ? " and the starter" : ""}.</li>
              <li>
                Write your <span className="font-mono">.subckt {spec.interface.subckt}</span> in{" "}
                <span className="font-mono">my-design.cir</span>.
              </li>
              <li>
                Run <span className="font-mono">ngspice -b testbench.cir</span>.
              </li>
            </ol>
            <ul className="mt-4 flex flex-col gap-2">
              {files.map((f) => (
                <li key={f.name}>
                  <ButtonLink
                    href={fileHref(f.name)}
                    download={f.name}
                    variant={f.name === "testbench.cir" ? "primary" : "secondary"}
                    size="small"
                    leadingIcon={RiDownload2Line}
                    className="w-full justify-start"
                    title={f.description}
                  >
                    <span className="font-mono">{f.name}</span>
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </Panel>

          {(spec.authors?.length || spec.source) && (
            <Panel title="Credits">
              {spec.authors?.length ? (
                <p className="mt-2 text-body-2-regular text-text-secondary">
                  Written by{" "}
                  {spec.authors.map((a, i) => (
                    <span key={a}>
                      {i > 0 && ", "}
                      <a
                        href={`https://github.com/${a}`}
                        className="text-signal underline-offset-2 hover:underline"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        @{a}
                      </a>
                    </span>
                  ))}
                </p>
              ) : null}
              {spec.source && (
                <p className="mt-2 text-body-2-regular text-text-secondary">
                  Source:{" "}
                  {spec.source.url ? (
                    <a
                      href={spec.source.url}
                      className="inline-flex items-center gap-1 text-signal underline-offset-2 hover:underline"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {spec.source.name}
                      <RiExternalLinkLine aria-hidden className="size-3.5" />
                    </a>
                  ) : (
                    spec.source.name
                  )}
                </p>
              )}
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}
