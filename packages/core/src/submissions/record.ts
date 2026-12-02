import { createHash } from "node:crypto";
import { compareScores } from "../grading/evaluate";
import type { GradeResult, GradeStatus } from "../grading/result";
import type { Credit } from "./rules";

/*
 * One stored result: results/<slug>/<login>.json on main, written by the
 * results workflow for every file in solutions/. The site builds its
 * leaderboards and profiles from these files alone.
 */

export interface SubmissionMeta {
  /** Pull request that last changed the solution file, when known. */
  pr: number | null;
  /** Commit on main that last changed it. */
  commit: string | null;
  /** ISO time of that commit: the submission time used to break ties. */
  date: string;
}

export interface ResultRecord {
  slug: string;
  login: string;
  /** sha256 of the netlist (line endings normalized), so unchanged files aren't regraded. */
  netlistSha256: string;
  status: GradeStatus;
  summary: string;
  problem: GradeResult["problem"];
  grader: GradeResult["grader"];
  measurements: GradeResult["measurements"];
  constraints: { id: string; value: number | null; pass: boolean }[];
  tolerance: { runs: number; passing: number; yield: number } | null;
  score: { metric: string; label: string; unit: string; direction: "min" | "max"; value: number }[] | null;
  partCount: number | null;
  agent: string;
  model: string;
  submission: SubmissionMeta;
}

export function netlistHash(text: string): string {
  return createHash("sha256").update(text.replace(/\r\n?/g, "\n")).digest("hex");
}

export function makeRecord(input: { slug: string; login: string; netlist: string; grade: GradeResult; credit: Credit; submission: SubmissionMeta }): ResultRecord {
  const { grade } = input;
  return {
    slug: input.slug,
    login: input.login,
    netlistSha256: netlistHash(input.netlist),
    status: grade.status,
    summary: grade.summary,
    problem: grade.problem,
    grader: grade.grader,
    measurements: grade.measurements,
    constraints: grade.constraints.map(({ id, value, pass }) => ({ id, value, pass })),
    tolerance: grade.tolerance && { runs: grade.tolerance.runs, passing: grade.tolerance.passing, yield: grade.tolerance.yield },
    score: grade.score?.map(({ metric, label, unit, direction, value }) => ({ metric, label, unit, direction, value })) ?? null,
    partCount: grade.static?.part_count ?? null,
    agent: input.credit.agent,
    model: input.credit.model,
    submission: input.submission,
  };
}

/** A stored record is current when it graded this exact netlist against this exact problem. */
export function isCurrent(record: ResultRecord | null, netlist: string, problemHash: string): boolean {
  return record !== null && record.netlistSha256 === netlistHash(netlist) && record.problem.hash === problemHash;
}

// ── Judging a pull request ──────────────────────────────────────────────────

export type JudgeAction = "merge" | "reject" | "retry";

export interface Judgement {
  action: JudgeAction;
  /** One sentence for the comment's headline. */
  reason: string;
}

/**
 * Merge a passing design unless the author already has one on main that
 * scores at least as well on the same problem version. A grader fault is
 * retried, never held against the submission.
 */
export function judge(grade: GradeResult, current: ResultRecord | null): Judgement {
  if (grade.status === "error") return { action: "retry", reason: "The grader failed on our side. A maintainer will re-run it; you don't need to change anything." };
  if (grade.status === "rejected") return { action: "reject", reason: "The netlist was rejected before simulation." };
  if (grade.status === "failed") return { action: "reject", reason: "The design doesn't meet the spec." };
  const comparable = current !== null && current.status === "passed" && current.score !== null && current.problem.hash === grade.problem.hash;
  if (comparable && compareScores(grade.score ?? [], current.score!) >= 0) {
    return { action: "reject", reason: "It passes, but it doesn't beat the design you already have on this problem." };
  }
  return { action: "merge", reason: current ? "It passes and improves on your current design." : "It passes." };
}

// ── Rankings ────────────────────────────────────────────────────────────────

export interface RankedEntry {
  rank: number;
  record: ResultRecord;
}

/** Passing records for one problem, best first; ties go to the earlier submission. */
export function rankProblem(records: readonly ResultRecord[], problemHash: string): RankedEntry[] {
  return records
    .filter((r) => r.status === "passed" && r.score && r.problem.hash === problemHash)
    .sort((a, b) => compareScores(a.score!, b.score!) || a.submission.date.localeCompare(b.submission.date) || a.login.localeCompare(b.login))
    .map((record, i) => ({ rank: i + 1, record }));
}

export interface ContributorStanding {
  rank: number;
  login: string;
  /** Problems with a passing design on the current version. */
  solved: number;
  /** Problems where this person ranks first. */
  records: number;
  /** When the current tally was reached: the latest submission among their passing designs. */
  reachedAt: string;
  /** Agents and models across their passing designs, most used first. */
  agents: string[];
  models: string[];
}

function byUse(values: string[]): string[] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v);
}

/** Global standings: most problems solved, then most #1 places, then whoever got there first. */
export function rankContributors(boards: readonly RankedEntry[][]): ContributorStanding[] {
  const people = new Map<string, { solved: ResultRecord[]; records: number }>();
  for (const board of boards) {
    for (const { rank, record } of board) {
      const p = people.get(record.login) ?? { solved: [], records: 0 };
      p.solved.push(record);
      if (rank === 1) p.records++;
      people.set(record.login, p);
    }
  }
  return [...people.entries()]
    .map(([login, p]) => ({
      login,
      solved: p.solved.length,
      records: p.records,
      reachedAt: p.solved.map((r) => r.submission.date).sort().at(-1)!,
      agents: byUse(p.solved.map((r) => r.agent)),
      models: byUse(p.solved.map((r) => r.model)),
    }))
    .sort((a, b) => b.solved - a.solved || b.records - a.records || a.reachedAt.localeCompare(b.reachedAt) || a.login.localeCompare(b.login))
    .map((s, i) => ({ rank: i + 1, ...s }));
}
