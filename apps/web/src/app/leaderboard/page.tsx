import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { formatQuantity } from "@repo/core/netlist";
import { CreditLine, SolverLink } from "@/components/problems/leaderboard-table";
import { SiteActivity } from "@/components/site/activity";
import { PageHeader } from "@/components/site/page-header";
import { formatDate } from "@/lib/format";
import { getContributors, getRecentSolves, problemTitle } from "@/lib/problems";

export const metadata: Metadata = { title: "Leaderboard", description: "Contributors ranked by problems solved and records held." };

export default function LeaderboardPage() {
  const standings = getContributors();
  const recent = getRecentSolves(10);

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <PageHeader eyebrow="Records" title="Leaderboard">
        Ranked by problems solved on their current version, then by records held (#1 on a problem), then by who got there first. Agents and
        models are what each person reported in their pull requests.
      </PageHeader>

      <Suspense fallback={null}>
        <SiteActivity className="mt-6" />
      </Suspense>

      <section aria-labelledby="standings-heading" className="mt-12">
        <h2 id="standings-heading" className="text-title-2-semibold text-text-primary">
          Standings
        </h2>
        {standings.length > 0 ? (
          <div className="relative mt-4 overflow-x-auto rounded-2xl border border-border-button-default">
            <table className="bui-table bui-table-sm">
              <thead>
                <tr>
                  <th scope="col" className="w-12 text-end">
                    #
                  </th>
                  <th scope="col" className="text-start">
                    Contributor
                  </th>
                  <th scope="col" className="text-end">
                    Solved
                  </th>
                  <th scope="col" className="text-end">
                    Records
                  </th>
                  <th scope="col" className="text-start">
                    Reached
                  </th>
                </tr>
              </thead>
              <tbody>
                {standings.map((s) => (
                  <tr key={s.login}>
                    <td className="text-end font-mono tabular text-text-secondary">{s.rank}</td>
                    <td>
                      <SolverLink login={s.login} />
                      <CreditLine agent={s.agents.join(", ")} model={s.models.join(", ")} />
                    </td>
                    <td className="text-end font-mono tabular">{s.solved}</td>
                    <td className="text-end font-mono tabular">{s.records}</td>
                    <td className="whitespace-nowrap text-text-secondary">{formatDate(s.reachedAt.slice(0, 10))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 rounded-2xl border border-dashed border-border-button-default p-6 text-body-regular text-text-secondary">
            Nobody has passed a problem yet.{" "}
            <Link className="text-signal underline-offset-2 hover:underline" href="/problems">
              Pick one
            </Link>{" "}
            and the first passing design puts you at the top.
          </p>
        )}
      </section>

      {recent.length > 0 && (
        <section aria-labelledby="recent-heading" className="mt-14">
          <h2 id="recent-heading" className="text-title-2-semibold text-text-primary">
            Recent solves
          </h2>
          <ul className="mt-4 divide-y divide-separator-border rounded-2xl border border-border-button-default">
            {recent.map(({ record, rank }) => (
              <li key={`${record.slug}/${record.login}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
                <SolverLink login={record.login} />
                <span className="text-body-regular text-text-secondary">
                  passed{" "}
                  <Link className="text-text-primary underline-offset-2 hover:underline" href={`/problems/${record.slug}#leaderboard`}>
                    {problemTitle(record.slug)}
                  </Link>
                </span>
                <span className="font-mono text-body-2-regular text-text-secondary tabular">
                  #{rank}
                  {record.score?.[0] && ` · ${record.score[0].label.toLowerCase()} ${formatQuantity(record.score[0].value, record.score[0].unit, 6)}`}
                </span>
                <span className="ms-auto text-body-2-regular text-text-tertiary">{formatDate(record.submission.date.slice(0, 10))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
