import type { GradeResult } from "../grading/result";
import { formatQuantity } from "../netlist/values";
import type { Judgement, ResultRecord } from "./record";
import type { Credit } from "./rules";

/*
 * The comment the bot posts on a submission pull request. Text that came
 * from the submitted netlist (rejection messages, simulator output) only
 * appears inside code spans or fenced blocks, so a netlist can't make the
 * bot post links, formatting or @mentions.
 */

/** Marker the workflow uses to find and update its own comment instead of adding a new one. */
export const COMMENT_MARKER = "<!-- grader-verdict -->";

const MAX_COMMENT = 60_000;

function codeSpan(s: string): string {
  const flat = s.replace(/`/g, "'").replace(/\s+/g, " ").trim().slice(0, 300);
  return `\`${flat || " "}\``;
}

function fenced(s: string): string {
  return ["```text", s.replace(/```/g, "'''").slice(0, 4000), "```"].join("\n");
}

const q = (v: number, unit: string) => formatQuantity(v, unit, 6);

function required(c: GradeResult["constraints"][number]): string {
  const f = (v: number) => (c.id === "tolerance_yield" ? `${Number((v * 100).toPrecision(6))}%` : q(v, c.unit));
  if (c.min !== undefined && c.max !== undefined) return `${f(c.min)} to ${f(c.max)}`;
  if (c.min !== undefined) return `≥ ${f(c.min)}`;
  return `≤ ${f(c.max!)}`;
}

function shown(c: GradeResult["constraints"][number]): string {
  if (c.value === null) return c.note ?? "no value";
  return c.id === "tolerance_yield" ? `${Number((c.value * 100).toPrecision(6))}%` : q(c.value, c.unit);
}

export interface CommentInput {
  pr: number;
  slug: string;
  login: string;
  credit: Credit;
  judgement: Judgement;
  grade: GradeResult;
  current: ResultRecord | null;
  /** Site origin, for links. */
  siteUrl: string;
}

export function renderComment(input: CommentInput): string {
  const { grade, judgement, current } = input;
  const headline = { merge: "Accepted", reject: "Not accepted", retry: "Grader error" }[judgement.action];
  const out: string[] = [COMMENT_MARKER, `### ${headline}`, "", judgement.reason, ""];

  out.push(
    `Problem [${input.slug}](${input.siteUrl}/problems/${input.slug}) version ${grade.problem.version} · ngspice ${grade.grader.ngspice} · grader ${grade.grader.version}`,
    `Credit: ${input.login} · agent ${codeSpan(input.credit.agent)} · model ${codeSpan(input.credit.model)}`,
    "",
  );

  if (grade.rejections.length) {
    out.push("**Problems found before simulation**", "");
    for (const r of grade.rejections.slice(0, 25)) out.push(`- ${r.line ? `line ${r.line}: ` : ""}${codeSpan(r.message)}`);
    out.push("");
  }

  if (grade.constraints.length) {
    out.push("| Check | Result | Required | |", "| --- | --- | --- | --- |");
    for (const c of grade.constraints) out.push(`| ${c.label} | ${shown(c)} | ${required(c)} | ${c.pass ? "pass" : "**fail**"} |`);
    out.push("");
  }

  if (grade.tolerance) {
    const t = grade.tolerance;
    out.push(`Monte Carlo: ${t.passing} of ${t.runs} builds pass (${Number((t.yield * 100).toPrecision(6))}%, ${t.distribution} errors).`, "");
  }

  if (grade.score?.length) {
    out.push(`Score: ${grade.score.map((s) => `${s.label} **${q(s.value, s.unit)}**`).join(" · ")}`);
    if (current?.score && current.problem.hash === grade.problem.hash) {
      out.push(`Your design on main: ${current.score.map((s) => `${s.label} ${q(s.value, s.unit)}`).join(" · ")}`);
    }
    out.push("");
  }

  if (grade.status !== "passed" && grade.log) {
    out.push("<details><summary>Simulator log</summary>", "", fenced(grade.log), "", "</details>", "");
  }

  if (judgement.action === "reject") {
    out.push("Push a fixed netlist to this pull request to grade it again, or close it if you're done.");
  } else if (judgement.action === "merge") {
    out.push("Merging now. The leaderboard updates once the site rebuilds.");
  }

  const text = out.join("\n");
  return text.length > MAX_COMMENT ? `${text.slice(0, MAX_COMMENT)}\n\n(truncated)` : text;
}

/** Comment for a pull request that isn't a valid submission at all (wrong files, wrong name). */
export function renderInvalidComment(reason: string, siteUrl: string): string {
  return [
    COMMENT_MARKER,
    "### Not a valid submission",
    "",
    reason,
    "",
    `How to submit: ${siteUrl}/join.txt`,
  ].join("\n");
}
