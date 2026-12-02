import type { Spec } from "@repo/core/spec";
import type { ContributorStanding, RankedEntry, ResultRecord } from "@repo/core/submissions";

/** Everything the site shows, as written to src/generated/site-data.json by scripts/gen-data.ts. */
export interface SiteData {
  problems: ProblemData[];
  /** Per problem: passing designs on the current version, best first. */
  boards: Record<string, RankedEntry[]>;
  /** Per problem: every stored result, including designs that no longer pass. */
  results: Record<string, ResultRecord[]>;
  contributors: ContributorStanding[];
}

export interface ProblemData {
  slug: string;
  spec: Spec;
  /** problem.md without its leading H1. */
  statement: string;
  harness: string;
  starter: string | null;
  gradingHash: string;
  files: ProblemFile[];
}

export interface ProblemFile {
  name: string;
  description: string;
  text: string;
}
