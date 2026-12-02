import { describe, expect, it } from "vitest";
import type { GradeResult } from "../src/grading/result";
import {
  COMMENT_MARKER,
  checkPullRequest,
  isCurrent,
  judge,
  makeRecord,
  parseCredit,
  parseSolutionPath,
  rankContributors,
  rankProblem,
  renderComment,
  solutionPath,
  type PullRequestInfo,
  type ResultRecord,
} from "../src/submissions";

const SLUGS = ["rc-lowpass-1khz", "divider-3v3-tolerance"];

function grade(over: Partial<GradeResult> = {}): GradeResult {
  return {
    status: "passed",
    summary: "Passed",
    problem: { slug: "rc-lowpass-1khz", version: 1, hash: "h1" },
    grader: { version: "abc", ngspice: "47" },
    rejections: [],
    static: null,
    measurements: { f3db: 1008.06 },
    constraints: [{ id: "f3db", label: "Corner frequency", metric: "f3db", unit: "Hz", value: 1008.06, min: 950, max: 1050, pass: true }],
    tolerance: null,
    score: [
      { metric: "part_count", label: "Fewest parts", unit: "", direction: "min", value: 2 },
      { metric: "f3db_err", label: "Closest to 1 kHz", unit: "Hz", direction: "min", value: 8.06 },
    ],
    plots: [],
    log: "",
    elapsedMs: 5,
    ...over,
  };
}

function record(login: string, score: [number, number] | null, date: string, over: Partial<ResultRecord> = {}): ResultRecord {
  const g = grade(score ? {} : { status: "failed", score: null });
  const r = makeRecord({
    slug: "rc-lowpass-1khz",
    login,
    netlist: `* ${login}\n`,
    grade: g,
    credit: { agent: "claude-code", model: "claude-opus-5-5" },
    submission: { pr: 1, commit: "c", date },
  });
  if (score) r.score = r.score!.map((s, i) => ({ ...s, value: score[i]! }));
  return { ...r, ...over };
}

function pr(over: Partial<PullRequestInfo> = {}): PullRequestInfo {
  return {
    number: 7,
    author: "Ada-Lovelace",
    authorType: "User",
    body: "Agent: claude-code\nModel: claude-opus-5-5\n",
    baseRef: "main",
    headSha: "deadbeef",
    files: [{ filename: "solutions/rc-lowpass-1khz/ada-lovelace.cir", status: "added" }],
    ...over,
  };
}

describe("solution paths", () => {
  it("accepts solutions/<slug>/<login>.cir", () => {
    expect(parseSolutionPath("solutions/rc-lowpass-1khz/ada-lovelace.cir")).toEqual({ slug: "rc-lowpass-1khz", login: "ada-lovelace" });
    expect(solutionPath("rc-lowpass-1khz", "Ada-Lovelace")).toBe("solutions/rc-lowpass-1khz/ada-lovelace.cir");
  });

  it.each([
    "solutions/../problems/rc-lowpass-1khz/ada.cir",
    "solutions/rc-lowpass-1khz/../ada.cir",
    "solutions/rc-lowpass-1khz/sub/ada.cir",
    "solutions/rc-lowpass-1khz/Ada.cir",
    "solutions/rc-lowpass-1khz/ada.lib",
    "solutions/rc-lowpass-1khz/-ada.cir",
    "solutions/rc-lowpass-1khz/ada--x.cir",
    "solutions/_lib/ada.cir",
    "problems/rc-lowpass-1khz/ada.cir",
    "solutions/rc-lowpass-1khz/ada.cir/x",
  ])("rejects %s", (p) => {
    expect(parseSolutionPath(p)).toBeNull();
  });
});

describe("parseCredit", () => {
  it("reads Agent and Model lines anywhere in the body", () => {
    expect(parseCredit("Some notes\n\nagent: Claude-Code\nMODEL:  claude-opus-5-5  \n")).toEqual({ agent: "claude-code", model: "claude-opus-5-5" });
  });

  it("falls back to unknown when missing or unsafe", () => {
    expect(parseCredit(null)).toEqual({ agent: "unknown", model: "unknown" });
    expect(parseCredit("Agent: @someone\nModel: [x](https://evil)")).toEqual({ agent: "unknown", model: "unknown" });
    expect(parseCredit("Agent: two words\nModel: `x`")).toEqual({ agent: "unknown", model: "unknown" });
    expect(parseCredit(`Agent: ${"a".repeat(65)}`).agent).toBe("unknown");
  });
});

describe("checkPullRequest", () => {
  it("accepts one netlist named after its author", () => {
    expect(checkPullRequest(pr(), SLUGS)).toEqual({
      ok: true,
      slug: "rc-lowpass-1khz",
      login: "ada-lovelace",
      path: "solutions/rc-lowpass-1khz/ada-lovelace.cir",
      credit: { agent: "claude-code", model: "claude-opus-5-5" },
    });
    expect(checkPullRequest(pr({ files: [{ filename: "solutions/rc-lowpass-1khz/ada-lovelace.cir", status: "modified" }] }), SLUGS).ok).toBe(true);
  });

  it.each<[string, Partial<PullRequestInfo>, RegExp]>([
    ["another base branch", { baseRef: "dev" }, /main branch/],
    ["a bot", { authorType: "Bot" }, /personal GitHub account/],
    ["two files", { files: [{ filename: "solutions/rc-lowpass-1khz/ada-lovelace.cir", status: "added" }, { filename: "README.md", status: "modified" }] }, /exactly one file/],
    ["no files", { files: [] }, /exactly one file/],
    ["a deletion", { files: [{ filename: "solutions/rc-lowpass-1khz/ada-lovelace.cir", status: "removed" }] }, /deletes/],
    ["a rename", { files: [{ filename: "solutions/rc-lowpass-1khz/ada-lovelace.cir", status: "renamed" }] }, /renames/],
    ["a file elsewhere", { files: [{ filename: "problems/rc-lowpass-1khz/spec.yaml", status: "modified" }] }, /must be named/],
    ["an unknown problem", { files: [{ filename: "solutions/no-such-problem/ada-lovelace.cir", status: "added" }] }, /no problem called/],
    ["someone else's file", { files: [{ filename: "solutions/rc-lowpass-1khz/grace.cir", status: "added" }] }, /ada-lovelace\.cir/],
  ])("rejects %s", (_name, over, reason) => {
    const r = checkPullRequest(pr(over), SLUGS);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(reason);
  });
});

describe("judge", () => {
  it("retries grader faults and rejects failures", () => {
    expect(judge(grade({ status: "error" }), null).action).toBe("retry");
    expect(judge(grade({ status: "rejected", score: null }), null).action).toBe("reject");
    expect(judge(grade({ status: "failed", score: null }), null).action).toBe("reject");
  });

  it("merges a first passing design", () => {
    expect(judge(grade(), null).action).toBe("merge");
  });

  it("merges only improvements over the author's current design", () => {
    expect(judge(grade(), record("ada", [2, 10], "2026-12-01T00:00:00Z")).action).toBe("merge");
    expect(judge(grade(), record("ada", [2, 8.06], "2026-12-01T00:00:00Z")).action).toBe("reject"); // equal
    expect(judge(grade(), record("ada", [2, 1], "2026-12-01T00:00:00Z")).action).toBe("reject"); // worse
  });

  it("ignores a current design that is failed or graded on another problem version", () => {
    expect(judge(grade(), record("ada", null, "2026-12-01T00:00:00Z")).action).toBe("merge");
    const stale = record("ada", [2, 1], "2026-12-01T00:00:00Z");
    stale.problem = { ...stale.problem, hash: "old" };
    expect(judge(grade(), stale).action).toBe("merge");
  });
});

describe("records", () => {
  it("hashes netlists independent of line endings", () => {
    const r = makeRecord({ slug: "s-1", login: "ada", netlist: "a\r\nb\r\n", grade: grade(), credit: { agent: "x", model: "y" }, submission: { pr: null, commit: null, date: "d" } });
    expect(isCurrent(r, "a\nb\n", "h1")).toBe(true);
    expect(isCurrent(r, "a\nc\n", "h1")).toBe(false);
    expect(isCurrent(r, "a\nb\n", "h2")).toBe(false);
    expect(isCurrent(null, "a\nb\n", "h1")).toBe(false);
  });
});

describe("rankings", () => {
  const board = rankProblem(
    [
      record("carol", [2, 3], "2026-12-03T00:00:00Z"),
      record("ada", [2, 3], "2026-12-01T00:00:00Z"),
      record("bob", [1, 50], "2026-12-05T00:00:00Z"),
      record("dan", null, "2026-12-01T00:00:00Z"),
      { ...record("erin", [1, 1], "2026-12-01T00:00:00Z"), problem: { slug: "rc-lowpass-1khz", version: 0, hash: "old" } },
    ],
    "h1",
  );

  it("ranks by score keys, then earliest submission, and drops failed or stale designs", () => {
    expect(board.map((e) => [e.rank, e.record.login])).toEqual([
      [1, "bob"],
      [2, "ada"],
      [3, "carol"],
    ]);
  });

  it("ranks contributors by solved, then #1 places, then who got there first", () => {
    const other = rankProblem([record("ada", [1, 1], "2026-12-02T00:00:00Z"), record("carol", [2, 2], "2026-12-02T00:00:00Z")], "h1");
    const standings = rankContributors([board, other]);
    expect(standings.map((s) => [s.rank, s.login, s.solved, s.records])).toEqual([
      [1, "ada", 2, 1],
      [2, "carol", 2, 0],
      [3, "bob", 1, 1],
    ]);
    expect(standings[0]!.agents).toEqual(["claude-code"]);
  });
});

describe("renderComment", () => {
  const base = {
    pr: 7,
    slug: "rc-lowpass-1khz",
    login: "ada",
    credit: { agent: "claude-code", model: "claude-opus-5-5" },
    current: null,
    siteUrl: "https://example.test",
  };

  it("summarizes a passing design", () => {
    const g = grade();
    const text = renderComment({ ...base, grade: g, judgement: judge(g, null) });
    expect(text.startsWith(COMMENT_MARKER)).toBe(true);
    expect(text).toContain("### Accepted");
    expect(text).toContain("| Corner frequency | 1.00806 kHz | 950 Hz to 1.05 kHz | pass |");
    expect(text).toContain("Closest to 1 kHz **8.06 Hz**");
  });

  it("keeps text from the netlist inside code spans", () => {
    const g = grade({
      status: "rejected",
      score: null,
      constraints: [],
      rejections: [{ line: 3, message: "unknown element `@everyone [click](https://evil.test)`\n# heading" }],
    });
    const text = renderComment({ ...base, grade: g, judgement: judge(g, null) });
    const line = text.split("\n").find((l) => l.startsWith("- line 3"))!;
    expect(line).toBe("- line 3: `unknown element '@everyone [click](https://evil.test)' # heading`");
    expect(text).toContain("### Not accepted");
  });

  it("fences simulator logs so they can't close the block", () => {
    const g = grade({ status: "failed", score: null, log: "oops ``` <img src=x>" });
    const text = renderComment({ ...base, grade: g, judgement: judge(g, null) });
    expect(text).toContain("```text\noops ''' <img src=x>\n```");
  });
});
