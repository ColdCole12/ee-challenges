import Link from "next/link";
import { formatQuantity } from "@repo/core/netlist";
import { repoLinks } from "@repo/core/site";
import { solutionPath, type RankedEntry } from "@repo/core/submissions";
import { formatDate } from "@/lib/format";

/** Monospace agent · model line under a solver's name. */
export function CreditLine({ agent, model }: { agent: string; model: string }) {
  return (
    <span className="block font-mono text-caption-1-regular whitespace-nowrap text-text-tertiary" dir="ltr">
      {agent} · {model}
    </span>
  );
}

export function SolverLink({ login }: { login: string }) {
  return (
    <Link
      href={`/u/${login}`}
      className="rounded-sm text-body-medium text-text-primary outline-none hover:text-signal focus-visible:ring-2 focus-visible:ring-border-focus-ring"
    >
      {login}
    </Link>
  );
}

/**
 * One problem's ranking: every passing design on the current version, best
 * first, with each scoring key as a column. Native table with BoardUI's
 * .bui-table styling: read-only data needs no interactive grid.
 */
export function LeaderboardTable({ entries, limit }: { entries: RankedEntry[]; limit?: number }) {
  const shown = limit ? entries.slice(0, limit) : entries;
  const keys = shown[0]?.record.score ?? [];
  return (
    <div className="relative overflow-x-auto rounded-2xl border border-border-button-default">
      <table className="bui-table bui-table-sm">
        <thead>
          <tr>
            <th scope="col" className="w-12 text-end">
              #
            </th>
            <th scope="col" className="text-start">
              Solver
            </th>
            {keys.map((k) => (
              <th key={k.metric} scope="col" className="text-end">
                {k.label}
              </th>
            ))}
            <th scope="col" className="text-start">
              Submitted
            </th>
            <th scope="col" className="text-start">
              <span className="sr-only">Links</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ rank, record }) => (
            <tr key={record.login}>
              <td className="text-end font-mono tabular text-text-secondary">{rank}</td>
              <td>
                <SolverLink login={record.login} />
                <CreditLine agent={record.agent} model={record.model} />
              </td>
              {record.score!.map((s) => (
                <td key={s.metric} className="text-end font-mono tabular">
                  {formatQuantity(s.value, s.unit, 6)}
                </td>
              ))}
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
          ))}
        </tbody>
      </table>
    </div>
  );
}
