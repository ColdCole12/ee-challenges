import "server-only";
import type { Spec, Tag } from "@repo/core/spec";
import type { ContributorStanding, RankedEntry, ResultRecord } from "@repo/core/submissions";
import snapshot from "@/generated/site-data.json";
import { formatDate } from "@/lib/format";
import type { ProblemData, ProblemFile, SiteData } from "@/lib/problem-data";

export type { ProblemData, ProblemFile };

/*
 * Everything comes from a snapshot that scripts/gen-data.ts writes before dev,
 * build and typecheck: problems validated by @repo/core, results written by
 * the Results workflow, and the rankings computed from them. Every page is
 * prerendered from it; an unknown slug or login is a lookup miss.
 */
const DATA = snapshot as unknown as SiteData;

/** What a card in the gallery needs. Plain data, so it can go to a client component. */
export interface ProblemSummary {
  slug: string;
  title: string;
  summary: string;
  difficulty: number;
  tags: Tag[];
  origin: Spec["origin"];
  version: number;
  published: string;
  publishedLabel: string;
  monteCarlo: boolean;
  /** People with a passing design on the current version. */
  solvers: number;
}

export function getProblemSummaries(): ProblemSummary[] {
  return DATA.problems
    .map(({ slug, spec }) => ({
      slug,
      title: spec.title,
      summary: spec.summary,
      difficulty: spec.difficulty,
      tags: [...spec.tags],
      origin: spec.origin,
      version: spec.version,
      published: spec.published,
      publishedLabel: formatDate(spec.published),
      monteCarlo: spec.tolerance !== undefined,
      solvers: DATA.boards[slug]?.length ?? 0,
    }))
    .sort((a, b) => b.published.localeCompare(a.published) || a.title.localeCompare(b.title));
}

export function getProblem(slug: string): ProblemData | null {
  return DATA.problems.find((p) => p.slug === slug) ?? null;
}

export function getProblemFile(slug: string, name: string): ProblemFile | null {
  return getProblem(slug)?.files.find((f) => f.name === name) ?? null;
}

export function getBoard(slug: string): RankedEntry[] {
  return DATA.boards[slug] ?? [];
}

export function getContributors(): ContributorStanding[] {
  return DATA.contributors;
}

export function problemTitle(slug: string): string {
  return getProblem(slug)?.spec.title ?? slug;
}

export interface ContributorProfile {
  standing: ContributorStanding | null;
  /** Every stored design by this person, with its rank where it currently passes. */
  designs: { record: ResultRecord; rank: number | null; of: number }[];
}

export function getContributor(login: string): ContributorProfile | null {
  const designs = Object.entries(DATA.results).flatMap(([slug, records]) =>
    records
      .filter((r) => r.login === login)
      .map((record) => {
        const board = DATA.boards[slug] ?? [];
        return { record, rank: board.find((e) => e.record.login === login)?.rank ?? null, of: board.length };
      }),
  );
  if (!designs.length) return null;
  designs.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.record.submission.date.localeCompare(a.record.submission.date));
  return { standing: DATA.contributors.find((c) => c.login === login) ?? null, designs };
}

/** Logins with at least one stored result, for static profile pages. */
export function getContributorLogins(): string[] {
  return [...new Set(Object.values(DATA.results).flatMap((rs) => rs.map((r) => r.login)))].sort();
}

/** The latest accepted designs across all problems, newest first. */
export function getRecentSolves(limit: number): { record: ResultRecord; rank: number }[] {
  return Object.values(DATA.boards)
    .flat()
    .sort((a, b) => b.record.submission.date.localeCompare(a.record.submission.date))
    .slice(0, limit)
    .map(({ record, rank }) => ({ record, rank }));
}
