#!/usr/bin/env node
/**
 * JSON plumbing for the GitHub workflows, so they need no jq and every step
 * can be tried locally. No dependencies.
 *
 *   node scripts/workflow.mjs pr-info <pull.json> <files.json>    prints the judge's pr.json
 *   node scripts/workflow.mjs submission-file <pr.json>           prints "<head-sha> <path>" if the one
 *                                                                 changed file is safe to fetch, else nothing
 *   node scripts/workflow.mjs outputs <verdict.json>              appends the verdict to $GITHUB_OUTPUT
 *
 * pull.json is GET /repos/{repo}/pulls/{n}; files.json is the first page of
 * GET /repos/{repo}/pulls/{n}/files (a valid submission has one file, so the
 * first page plus changed_files is all the judge needs).
 */
import { randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";

const [command, ...args] = process.argv.slice(2);
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

const SHA_RE = /^[0-9a-f]{40}$/;
const PATH_RE = /^solutions\/[a-z0-9-]+\/[a-z0-9-]+\.cir$/;

function prInfo(pullFile, filesFile) {
  const pull = readJson(pullFile);
  const page = readJson(filesFile);
  const files = page.map((f) => ({ filename: String(f.filename), status: String(f.status) }));
  // Keep the count honest when the pull request has more files than the page holds.
  for (let i = files.length; i < Number(pull.changed_files ?? files.length); i++) files.push({ filename: "(more files)", status: "modified" });
  return {
    number: pull.number,
    author: pull.user?.login ?? "",
    authorType: pull.user?.type ?? "",
    body: pull.body ?? null,
    baseRef: pull.base?.ref ?? "",
    headSha: pull.head?.sha ?? "",
    files,
  };
}

function submissionFile(prFile) {
  const pr = readJson(prFile);
  if (pr.files.length !== 1) return "";
  const { filename } = pr.files[0];
  return SHA_RE.test(pr.headSha) && PATH_RE.test(filename) ? `${pr.headSha} ${filename}` : "";
}

/** Appends name=value lines, using a random heredoc delimiter for multi-line values. */
function outputs(verdictFile) {
  const v = readJson(verdictFile);
  const values = {
    action: v.action,
    summary: v.summary,
    head_sha: v.headSha,
    subject: v.commitSubject ?? "",
    body: v.commitBody ?? "",
    comment: v.comment,
  };
  const lines = Object.entries(values).map(([k, val]) => {
    const text = String(val);
    if (!text.includes("\n")) return `${k}=${text}\n`;
    const delim = `ghadelimiter_${randomUUID()}`;
    return `${k}<<${delim}\n${text}\n${delim}\n`;
  });
  const target = process.env.GITHUB_OUTPUT;
  if (target) appendFileSync(target, lines.join(""));
  else process.stdout.write(lines.join(""));
}

switch (command) {
  case "pr-info":
    process.stdout.write(`${JSON.stringify(prInfo(args[0], args[1]), null, 2)}\n`);
    break;
  case "submission-file":
    process.stdout.write(submissionFile(args[0]));
    break;
  case "outputs":
    outputs(args[0]);
    break;
  default:
    console.error("usage: workflow.mjs pr-info <pull.json> <files.json> | submission-file <pr.json> | outputs <verdict.json>");
    process.exit(2);
}
