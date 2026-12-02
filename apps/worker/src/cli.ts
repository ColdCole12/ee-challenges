/**
 * Grader CLI (runs inside the grader image).
 *
 *   grade <slug> <netlist-file> [--json]   grade one netlist
 *   references [--update] [--only <slug>]   grade every reference solution and compare with reference/expected.json
 *   selftest [--allow-network]              check ngspice runs and the sandbox has no network
 *   judge --pr <pr.json> --submission <file> [--site-url <url>]
 *                                           decide a submission pull request; prints the verdict as JSON
 *   results [--force] [--meta <meta.json>]  grade new or changed solutions/ files into results/
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { deterministicPart, type GradeResult } from "@repo/core";
import { findProblemDirs, loadProblem } from "@repo/core/problems";
import { graderEnv } from "./config";
import { gradeSubmission } from "./grade";
import { judgePullRequest, syncResults, type SolutionMeta } from "./submissions";
import { runCapped, sandboxCommand } from "./sandbox";

const env = graderEnv();
const [command, ...rest] = process.argv.slice(2);
const flag = (name: string) => rest.includes(name);
const option = (name: string) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : undefined;
};

async function main(): Promise<number> {
  switch (command) {
    case "grade":
      return grade();
    case "references":
      return references();
    case "selftest":
      return selftest();
    case "judge":
      return judgeCommand();
    case "results":
      return resultsCommand();
    default:
      console.error(
        "usage: grade <slug> <netlist> [--json] | references [--update] [--only <slug>] | selftest [--allow-network] | judge --pr <file> --submission <file> | results [--force] [--meta <file>]",
      );
      return 2;
  }
}

async function grade(): Promise<number> {
  const [slug, file] = rest.filter((a) => !a.startsWith("--"));
  if (!slug || !file) {
    console.error("usage: grade <slug> <netlist-file> [--json]");
    return 2;
  }
  const problem = loadProblem(env.problemsDir, slug);
  const result = await gradeSubmission(problem, readFileSync(file, "utf8"), env);
  if (flag("--json")) console.log(JSON.stringify(result, null, 2));
  else printResult(result);
  return result.status === "passed" ? 0 : 1;
}

/** Golden file contents: the deterministic part, minus fields that only restate the problem. */
function golden(r: GradeResult) {
  const { status, problem, static: st, measurements, tolerance, score } = deterministicPart(r);
  return { status, problem, static: st, measurements, tolerance, score };
}

async function references(): Promise<number> {
  const only = option("--only");
  let failures = 0;
  for (const slug of findProblemDirs(env.problemsDir)) {
    if (only && slug !== only) continue;
    const problem = loadProblem(env.problemsDir, slug);
    if (!problem.reference) {
      console.log(`  skip  ${slug} (no reference)`);
      continue;
    }
    const result = await gradeSubmission(problem, problem.reference, env);
    const expectedPath = join(problem.dir, "reference", "expected.json");
    const actual = golden(result);
    if (result.status !== "passed") {
      failures++;
      console.log(`  FAIL  ${slug}: reference does not pass (${result.summary})`);
      printResult(result, "          ");
      continue;
    }
    if (flag("--update")) {
      writeFileSync(expectedPath, `${JSON.stringify(actual, null, 2)}\n`);
      console.log(`  wrote ${slug}/reference/expected.json (${result.summary}, ${result.elapsedMs} ms)`);
      continue;
    }
    if (!existsSync(expectedPath)) {
      failures++;
      console.log(`  FAIL  ${slug}: reference/expected.json is missing; run with --update`);
      continue;
    }
    const expected = JSON.parse(readFileSync(expectedPath, "utf8"));
    const diffs = diff(expected, actual);
    if (diffs.length) {
      failures++;
      console.log(`  FAIL  ${slug}: result differs from expected.json (grading is not deterministic, or the problem changed without --update)`);
      for (const d of diffs.slice(0, 20)) console.log(`          ${d}`);
    } else {
      console.log(`  ok    ${slug} (${result.summary}, ${result.elapsedMs} ms)`);
    }
  }
  return failures ? 1 : 0;
}

async function selftest(): Promise<number> {
  const problems = findProblemDirs(env.problemsDir);
  console.log(`grader ${env.graderVersion}, ngspice ${env.ngspiceVersion}, sandbox ${env.sandbox}, ${problems.length} problem(s)`);

  // 1. Network must be unreachable from where ngspice runs.
  let reachable: boolean;
  if (env.sandbox === "bwrap") {
    // bash's /dev/tcp: a probe light enough to run under the simulator's rlimits (Node's V8 isn't).
    const { cmd, args, cwd, env: e } = sandboxCommand("bwrap", {
      jobDir: "/tmp",
      ngspiceRoot: env.ngspiceRoot,
      argv: ["/usr/bin/bash", "-c", "exec 3<>/dev/tcp/1.1.1.1/53 && exit 10 || exit 0"],
      limits: { wallMs: 5000, cpuSeconds: 5, memoryBytes: 256 * 1024 * 1024, fileBytes: 1024, stdoutBytes: 1024 },
    });
    const r = await runCapped(cmd, args, { cwd, env: e, wallMs: 8000, maxBytes: 4096 });
    if (r.exitCode !== 0 && r.exitCode !== 10) {
      console.error(`sandbox failed to start (exit ${r.exitCode}): ${r.stderr.trim()}`);
      return 1;
    }
    reachable = r.exitCode === 10;
  } else {
    reachable = await new Promise<boolean>((resolve) => {
      const s = connect(53, "1.1.1.1");
      s.setTimeout(3000, () => (s.destroy(), resolve(false)));
      s.on("connect", () => (s.destroy(), resolve(true)));
      s.on("error", () => resolve(false));
    });
  }
  console.log(`network from the simulator: ${reachable ? "REACHABLE" : "blocked"}`);
  if (reachable && !flag("--allow-network")) {
    console.error("refusing to grade: the simulator can reach the network");
    return 1;
  }

  // 2. A known circuit must grade to a known result.
  const slug = problems.find((s) => s === "rc-lowpass-1khz") ?? problems[0];
  if (!slug) return 1;
  const problem = loadProblem(env.problemsDir, slug);
  if (!problem.reference) return 1;
  const result = await gradeSubmission(problem, problem.reference, env);
  console.log(`${slug} reference: ${result.summary} (${result.elapsedMs} ms)`);
  return result.status === "passed" ? 0 : 1;
}

async function judgeCommand(): Promise<number> {
  const prFile = option("--pr");
  const submission = option("--submission");
  if (!prFile || !submission) {
    console.error("usage: judge --pr <pr.json> --submission <file> [--site-url <url>]");
    return 2;
  }
  const verdict = await judgePullRequest(env, prFile, submission, option("--site-url") ?? "https://example.invalid");
  console.log(JSON.stringify(verdict, null, 2));
  return 0;
}

async function resultsCommand(): Promise<number> {
  const metaFile = option("--meta");
  const meta: SolutionMeta = metaFile ? JSON.parse(readFileSync(metaFile, "utf8")) : {};
  const faults = await syncResults(env, meta, flag("--force"), (line) => console.log(line));
  if (faults) console.error(`${faults} solution(s) hit a grader fault; their previous results were kept`);
  return faults ? 1 : 0;
}

function printResult(r: GradeResult, indent = ""): void {
  const out: string[] = [`${r.summary}`];
  for (const e of r.rejections) out.push(`  ${e.line ? `line ${e.line}: ` : ""}${e.message}`);
  for (const c of r.constraints) {
    const bounds = [c.min !== undefined ? `≥ ${c.min}` : "", c.max !== undefined ? `≤ ${c.max}` : ""].filter(Boolean).join(", ");
    const value = c.value === null ? (c.note ?? "n/a") : `${c.value}${c.unit ? ` ${c.unit}` : ""}`;
    out.push(`  ${c.pass ? "PASS" : "FAIL"}  ${c.label}: ${value}  (${bounds})`);
  }
  if (r.tolerance) out.push(`  Monte Carlo: ${r.tolerance.passing}/${r.tolerance.runs} runs pass (yield ${(r.tolerance.yield * 100).toFixed(2)}%)`);
  if (r.status !== "passed" && r.log) out.push("  simulator log:", ...r.log.split("\n").slice(0, 12).map((l) => `    ${l}`));
  console.log(out.map((l) => indent + l).join("\n"));
}

function diff(expected: unknown, actual: unknown, path = ""): string[] {
  if (typeof expected !== "object" || expected === null || typeof actual !== "object" || actual === null) {
    return Object.is(expected, actual) ? [] : [`${path || "(root)"}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];
  }
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  return [...keys].flatMap((k) => diff((expected as Record<string, unknown>)[k], (actual as Record<string, unknown>)[k], path ? `${path}.${k}` : k));
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(2);
  },
);
