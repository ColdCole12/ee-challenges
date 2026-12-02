/*
 * The two commands behind the GitHub workflows. Both run inside the grader
 * container, with no network and no GitHub token: the workflow gathers the
 * pull request data, these commands decide, and the workflow acts.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  MAX_SOLUTION_BYTES,
  checkPullRequest,
  isCurrent,
  judge,
  makeRecord,
  parseSolutionPath,
  renderComment,
  renderInvalidComment,
  resultPath,
  type Credit,
  type PullRequestInfo,
  type ResultRecord,
  type SubmissionMeta,
} from "@repo/core/submissions";
import { findProblemDirs, loadProblem, type LoadedProblem } from "@repo/core/problems";
import type { GraderEnv } from "./config";
import { gradeSubmission } from "./grade";

/** What `judge` prints: everything the workflow needs to comment and, maybe, merge. */
export interface Verdict {
  action: "merge" | "reject" | "retry" | "invalid";
  reason: string;
  pr: number;
  headSha: string;
  slug: string | null;
  login: string | null;
  credit: Credit | null;
  summary: string;
  /** Squash-merge commit subject and body; the body carries the credit lines the results job reads back. */
  commitSubject: string | null;
  commitBody: string | null;
  comment: string;
}

/** results/<slug>/<login>.json, under whatever folder RESULTS_DIR names. */
function recordFile(env: GraderEnv, slug: string, login: string): string {
  return join(env.resultsDir, slug, `${login}.json`);
}

function readRecord(env: GraderEnv, slug: string, login: string): ResultRecord | null {
  const p = recordFile(env, slug, login);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8")) as ResultRecord;
  } catch {
    return null;
  }
}

export async function judgePullRequest(env: GraderEnv, prFile: string, submissionFile: string, siteUrl: string): Promise<Verdict> {
  const pr = JSON.parse(readFileSync(prFile, "utf8")) as PullRequestInfo;
  const invalid = (reason: string): Verdict => ({
    action: "invalid",
    reason,
    pr: pr.number,
    headSha: pr.headSha,
    slug: null,
    login: null,
    credit: null,
    summary: reason,
    commitSubject: null,
    commitBody: null,
    comment: renderInvalidComment(reason, siteUrl),
  });

  const check = checkPullRequest(pr, findProblemDirs(env.problemsDir));
  if (!check.ok) return invalid(check.reason);
  if (!existsSync(submissionFile)) return invalid(`Couldn't read ${check.path} from the pull request.`);
  if (statSync(submissionFile).size > MAX_SOLUTION_BYTES) return invalid(`${check.path} is larger than ${MAX_SOLUTION_BYTES / 1024} KB.`);

  const problem = loadProblem(env.problemsDir, check.slug);
  const netlist = readFileSync(submissionFile, "utf8");
  const grade = await gradeSubmission(problem, netlist, env);
  const current = readRecord(env, check.slug, check.login);
  const judgement = judge(grade, current);

  return {
    action: judgement.action,
    reason: judgement.reason,
    pr: pr.number,
    headSha: pr.headSha,
    slug: check.slug,
    login: check.login,
    credit: check.credit,
    summary: grade.summary,
    commitSubject: `Accept ${check.slug} from ${check.login} (#${pr.number})`,
    commitBody: [`Agent: ${check.credit.agent}`, `Model: ${check.credit.model}`, `Submission: #${pr.number}`].join("\n"),
    comment: renderComment({ pr: pr.number, slug: check.slug, login: check.login, credit: check.credit, judgement, grade, current, siteUrl }),
  };
}

// ── results ─────────────────────────────────────────────────────────────────

/** Per solution file: where it came from, read from git history by scripts/solution-meta.mjs. */
export type SolutionMeta = Record<string, Partial<SubmissionMeta> & Partial<Credit>>;

const EPOCH = "1970-01-01T00:00:00Z";

/** Every file one level down, as repo-relative paths ("solutions/<slug>/<file>") plus where it is on disk. */
function listFiles(dir: string, prefix: string): { rel: string; abs: string }[] {
  if (!existsSync(dir)) return [];
  const out: { rel: string; abs: string }[] = [];
  for (const slug of readdirSync(dir).sort()) {
    const sub = join(dir, slug);
    if (!statSync(sub).isDirectory()) continue;
    for (const f of readdirSync(sub).sort()) out.push({ rel: `${prefix}/${slug}/${f}`, abs: join(sub, f) });
  }
  return out;
}

/**
 * Brings results/ in line with solutions/: grades new or changed netlists,
 * regrades everything for a problem whose grading files changed, and drops
 * results whose solution is gone. Returns the number of grader faults.
 */
export async function syncResults(env: GraderEnv, meta: SolutionMeta, force: boolean, log: (line: string) => void): Promise<number> {
  const problems = new Map<string, LoadedProblem>();
  for (const slug of findProblemDirs(env.problemsDir)) problems.set(slug, loadProblem(env.problemsDir, slug));
  const keep = new Set<string>();
  let faults = 0;

  for (const { rel, abs } of listFiles(env.solutionsDir, "solutions")) {
    const parsed = parseSolutionPath(rel);
    const problem = parsed && problems.get(parsed.slug);
    if (!parsed || !problem) {
      log(`  skip   ${rel} (not a solution file for a known problem)`);
      continue;
    }
    const out = resultPath(parsed.slug, parsed.login);
    keep.add(out);
    const netlist = readFileSync(abs, "utf8");
    const existing = readRecord(env, parsed.slug, parsed.login);
    if (!force && isCurrent(existing, netlist, problem.gradingHash)) {
      log(`  same   ${rel}`);
      continue;
    }

    const m = meta[rel] ?? {};
    const grade = await gradeSubmission(problem, netlist, env);
    if (grade.status === "error") {
      faults++;
      log(`  FAULT  ${rel}: ${grade.summary} (kept the previous result)`);
      continue;
    }
    const record = makeRecord({
      slug: parsed.slug,
      login: parsed.login,
      netlist,
      grade,
      credit: { agent: m.agent ?? existing?.agent ?? "unknown", model: m.model ?? existing?.model ?? "unknown" },
      submission: {
        pr: m.pr ?? existing?.submission.pr ?? null,
        commit: m.commit ?? existing?.submission.commit ?? null,
        date: m.date ?? existing?.submission.date ?? EPOCH,
      },
    });
    const file = recordFile(env, parsed.slug, parsed.login);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
    log(`  graded ${rel}: ${grade.summary}`);
  }

  // Results whose solution file is gone.
  for (const { rel, abs } of listFiles(env.resultsDir, "results")) {
    if (!keep.has(rel)) {
      rmSync(abs);
      log(`  drop   ${rel} (solution removed)`);
    }
  }
  return faults;
}
