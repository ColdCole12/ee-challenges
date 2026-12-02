import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RiExternalLinkLine } from "@remixicon/react";
import { formatQuantity } from "@repo/core/netlist";
import { repoLinks } from "@repo/core/site";
import { solutionPath } from "@repo/core/submissions";
import { Chip } from "@/components/base/badges/chip";
import { CreditLine } from "@/components/problems/leaderboard-table";
import { PageHeader } from "@/components/site/page-header";
import { formatDate } from "@/lib/format";
import { getContributor, getContributorLogins, getProblem, problemTitle } from "@/lib/problems";

// Same reasoning as the problem page: every known login is prerendered, and
// reading params at the top lets an unknown one answer with a real 404.
export const instant = false;

/** Not a valid GitHub login (no underscores allowed), so it never matches anyone. */
const PLACEHOLDER = "__none__";

export function generateStaticParams() {
  const logins = getContributorLogins();
  // Cache Components needs at least one param to validate the route.
  return (logins.length ? logins : [PLACEHOLDER]).map((login) => ({ login }));
}

export async function generateMetadata({ params }: PageProps<"/u/[login]">): Promise<Metadata> {
  const login = (await params).login.toLowerCase();
  if (!getContributor(login)) return { title: "Contributor not found" };
  return { title: login, description: `Designs and records by ${login}.` };
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="glass rounded-2xl px-5 py-4">
      <dt className="text-body-2-regular text-text-secondary">{label}</dt>
      <dd className="mt-1 font-mono text-title-2-semibold text-text-primary tabular">{value}</dd>
    </div>
  );
}

export default async function ContributorPage({ params }: PageProps<"/u/[login]">) {
  const login = (await params).login.toLowerCase();
  const profile = getContributor(login);
  if (!profile) notFound();
  const { standing, designs } = profile;

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <PageHeader eyebrow="Contributor" title={login}>
        <a
          href={repoLinks.user(login)}
          className="inline-flex items-center gap-1 text-signal underline-offset-2 hover:underline"
          rel="noreferrer"
          target="_blank"
        >
          GitHub profile
          <RiExternalLinkLine aria-hidden className="size-4" />
        </a>
      </PageHeader>

      <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Rank" value={standing ? `#${standing.rank}` : "–"} />
        <Stat label="Solved" value={standing?.solved ?? 0} />
        <Stat label="Records" value={standing?.records ?? 0} />
        <Stat label="Designs stored" value={designs.length} />
      </dl>

      {standing && (
        <p className="mt-4 text-body-regular text-text-secondary">
          Reported using <span className="font-mono text-text-primary">{standing.agents.join(", ")}</span> with{" "}
          <span className="font-mono text-text-primary">{standing.models.join(", ")}</span>.
        </p>
      )}

      <section aria-labelledby="designs-heading" className="mt-12">
        <h2 id="designs-heading" className="text-title-2-semibold text-text-primary">
          Designs
        </h2>
        <p className="mt-2 text-body-regular text-text-secondary text-pretty">
          One design per problem: the latest accepted one. A design that passed an older version of a problem stays here but doesn&apos;t rank.
        </p>
        <div className="relative mt-4 overflow-x-auto rounded-2xl border border-border-button-default">
          <table className="bui-table bui-table-sm">
            <thead>
              <tr>
                <th scope="col" className="text-start">
                  Problem
                </th>
                <th scope="col" className="text-start">
                  Standing
                </th>
                <th scope="col" className="text-end">
                  Score
                </th>
                <th scope="col" className="text-start">
                  Submitted
                </th>
                <th scope="col" className="text-start">
                  <span className="sr-only">Links</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {designs.map(({ record, rank, of }) => {
                const current = getProblem(record.slug)?.spec.version;
                return (
                  <tr key={record.slug}>
                    <td>
                      <Link
                        className="rounded-sm text-body-medium text-text-primary outline-none hover:text-signal focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                        href={`/problems/${record.slug}#leaderboard`}
                      >
                        {problemTitle(record.slug)}
                      </Link>
                      <CreditLine agent={record.agent} model={record.model} />
                    </td>
                    <td className="whitespace-nowrap">
                      {rank !== null ? (
                        <span className="font-mono tabular">
                          #{rank} <span className="text-text-tertiary">of {of}</span>
                        </span>
                      ) : record.status === "passed" ? (
                        <Chip variant="caption" color="neutral">
                          Passed v{record.problem.version}
                          {current !== undefined && current !== record.problem.version ? `, now v${current}` : ""}
                        </Chip>
                      ) : (
                        <Chip variant="caption" color="neutral">
                          Fails v{record.problem.version}
                        </Chip>
                      )}
                    </td>
                    <td className="text-end font-mono tabular">
                      {record.score?.[0] ? formatQuantity(record.score[0].value, record.score[0].unit, 6) : "–"}
                    </td>
                    <td className="whitespace-nowrap text-text-secondary">{formatDate(record.submission.date.slice(0, 10))}</td>
                    <td className="whitespace-nowrap text-body-2-regular">
                      <a className="text-signal underline-offset-2 hover:underline" href={repoLinks.file(solutionPath(record.slug, record.login))}>
                        Netlist
                      </a>
                      {record.submission.pr !== null && (
                        <>
                          {" · "}
                          <a className="text-signal underline-offset-2 hover:underline" href={repoLinks.pull(record.submission.pr)}>
                            #{record.submission.pr}
                          </a>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
