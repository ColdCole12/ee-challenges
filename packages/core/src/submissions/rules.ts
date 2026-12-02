/*
 * What a submission pull request may contain, and who gets credit for it.
 *
 * A submission is a pull request that adds or changes exactly one file,
 * solutions/<slug>/<github-login>.cir, where the login is the pull request
 * author's, in lowercase. Credit goes to that author. The agent and model
 * come from "Agent:" and "Model:" lines in the pull request body.
 */

export const SOLUTIONS_DIR = "solutions";
export const RESULTS_DIR = "results";
export const SUBMISSION_BRANCH = "main";

/** GitHub logins: 1-39 characters, letters, digits and single hyphens, no leading or trailing hyphen. */
const LOGIN_RE = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,63}$/;
const SOLUTION_PATH_RE = /^solutions\/([^/]+)\/([^/]+)\.cir$/;

export function isLogin(s: string): boolean {
  return LOGIN_RE.test(s);
}

export function solutionPath(slug: string, login: string): string {
  return `${SOLUTIONS_DIR}/${slug}/${login.toLowerCase()}.cir`;
}

export function resultPath(slug: string, login: string): string {
  return `${RESULTS_DIR}/${slug}/${login.toLowerCase()}.json`;
}

export function parseSolutionPath(path: string): { slug: string; login: string } | null {
  const m = SOLUTION_PATH_RE.exec(path);
  if (!m) return null;
  const [, slug, login] = m;
  if (!slug || !login || !SLUG_RE.test(slug) || !LOGIN_RE.test(login)) return null;
  return { slug, login };
}

// ── Credit ──────────────────────────────────────────────────────────────────

export interface Credit {
  /** The tool, e.g. claude-code, codex, cursor; "none" for a person working by hand. */
  agent: string;
  /** Exact model id, e.g. claude-opus-5-5. */
  model: string;
}

/** One token: letters, digits and . _ : / + -. No spaces, no @ (so nothing can mention anyone). */
const CREDIT_RE = /^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,63}$/;

function creditLine(body: string, key: string): string {
  const m = new RegExp(`^\\s*${key}\\s*:\\s*(\\S+)\\s*$`, "im").exec(body);
  const value = m?.[1] ?? "";
  return CREDIT_RE.test(value) ? value : "unknown";
}

export function parseCredit(body: string | null | undefined): Credit {
  const text = body ?? "";
  return { agent: creditLine(text, "Agent").toLowerCase(), model: creditLine(text, "Model") };
}

// ── Pull request checks ─────────────────────────────────────────────────────

/** The parts of a pull request the checks need, gathered by the workflow from the GitHub API. */
export interface PullRequestInfo {
  number: number;
  author: string;
  /** GitHub's user type: "User", "Bot" or "Organization". */
  authorType: string;
  body: string | null;
  baseRef: string;
  headSha: string;
  files: { filename: string; status: string }[];
}

export type PullRequestCheck =
  | { ok: true; slug: string; login: string; path: string; credit: Credit }
  | { ok: false; reason: string };

export const MAX_SOLUTION_BYTES = 64 * 1024;

export function checkPullRequest(pr: PullRequestInfo, problemSlugs: readonly string[]): PullRequestCheck {
  const fail = (reason: string): PullRequestCheck => ({ ok: false, reason });
  const login = pr.author.toLowerCase();

  if (pr.baseRef !== SUBMISSION_BRANCH) return fail(`Submissions go to the ${SUBMISSION_BRANCH} branch, not ${pr.baseRef}.`);
  if (pr.authorType !== "User") return fail("Submissions must come from a personal GitHub account.");
  if (!isLogin(login)) return fail("The pull request author's login can't be used as a file name.");
  if (pr.files.length !== 1) {
    return fail(`A submission changes exactly one file, ${solutionPath("<slug>", login)}. This pull request changes ${pr.files.length}.`);
  }
  const file = pr.files[0]!;
  if (file.status !== "added" && file.status !== "modified") {
    return fail(`A submission adds or edits one netlist file. This pull request ${file.status === "removed" ? "deletes" : "renames"} ${file.filename}.`);
  }
  const parsed = parseSolutionPath(file.filename);
  if (!parsed) return fail(`The file must be named ${solutionPath("<slug>", login)}.`);
  if (!problemSlugs.includes(parsed.slug)) return fail(`There's no problem called ${parsed.slug}.`);
  if (parsed.login !== login) {
    return fail(`Credit follows the pull request author, so the file must be ${solutionPath(parsed.slug, login)}.`);
  }
  return { ok: true, slug: parsed.slug, login, path: file.filename, credit: parseCredit(pr.body) };
}
