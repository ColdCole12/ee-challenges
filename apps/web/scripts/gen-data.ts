/**
 * Builds src/generated/site-data.json, the only data the web app reads:
 *   - every folder in problems/, loaded and validated by @repo/core;
 *   - every results/<slug>/<login>.json, written by the Results workflow;
 *   - the leaderboards computed from them.
 * The app never reads the repo at request time, so nothing outside the app
 * gets traced into the server bundle and an unknown URL is a plain 404.
 *
 * Runs before dev, build and typecheck. Exits non-zero on an invalid problem
 * or a malformed result file.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LOCAL_DESIGN_FILE, composeLocalTestbench } from "@repo/core/grading";
import { ProblemLoadError, loadAllProblems, type LoadedProblem } from "@repo/core/problems";
import { isLogin, rankContributors, rankProblem, type ResultRecord } from "@repo/core/submissions";
import type { ProblemData, ProblemFile, SiteData } from "../src/lib/problem-data";

const here = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(here, "../../..");
const OUT = resolve(here, "../src/generated/site-data.json");

function files(p: LoadedProblem): ProblemFile[] {
  const list: ProblemFile[] = [
    {
      name: "testbench.cir",
      description: `Runnable deck. Put your design in ${LOCAL_DESIGN_FILE} beside it and run ngspice -b testbench.cir.`,
      text: composeLocalTestbench({ spec: p.spec, slug: p.slug, harness: p.harness, libraries: p.libraries }),
    },
  ];
  if (p.starter !== null) list.push({ name: "starter.cir", description: "Empty DUT subcircuit with the right ports.", text: p.starter });
  list.push({ name: "spec.yaml", description: "The full spec the grader checks: parts, analyses, constraints, scoring.", text: readFileSync(join(p.dir, "spec.yaml"), "utf8") });
  list.push({ name: "harness.cir", description: "The test bench circuit and .meas lines on their own.", text: p.harness });
  for (const lib of p.libraries) {
    list.push({ name: `${lib.name}.lib`, description: "Models you may use. Already inside testbench.cir.", text: lib.text });
  }
  return list;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** results/<slug>/<login>.json for known problems; the file's place must match what it says. */
function loadResults(slugs: Set<string>): Record<string, ResultRecord[]> {
  const dir = join(REPO_ROOT, "results");
  const out: Record<string, ResultRecord[]> = {};
  for (const slug of slugs) out[slug] = [];
  if (!existsSync(dir)) return out;
  for (const slug of readdirSync(dir).sort()) {
    const sub = join(dir, slug);
    if (!statSync(sub).isDirectory()) continue;
    if (!slugs.has(slug)) {
      console.warn(`results: skipping results/${slug}/ (no such problem)`);
      continue;
    }
    for (const file of readdirSync(sub).sort()) {
      const where = `results/${slug}/${file}`;
      const login = file.replace(/\.json$/, "");
      if (!file.endsWith(".json") || !isLogin(login)) fail(`results: unexpected file ${where}`);
      let record: ResultRecord;
      try {
        record = JSON.parse(readFileSync(join(sub, file), "utf8")) as ResultRecord;
      } catch (e) {
        fail(`results: ${where} is not valid JSON (${(e as Error).message})`);
      }
      if (record.slug !== slug || record.login !== login || typeof record.submission?.date !== "string") {
        fail(`results: ${where} doesn't match its location or is missing fields`);
      }
      out[slug]!.push(record);
    }
  }
  return out;
}

let problems: LoadedProblem[];
try {
  problems = loadAllProblems(join(REPO_ROOT, "problems"));
} catch (e) {
  if (e instanceof ProblemLoadError) fail(e.message);
  throw e;
}

const problemData: ProblemData[] = problems.map((p) => ({
  slug: p.slug,
  spec: p.spec,
  // The page renders the title itself, so a leading H1 is dropped.
  statement: p.statement.replace(/^\s*#\s[^\n]*\n+/, ""),
  harness: p.harness,
  starter: p.starter,
  gradingHash: p.gradingHash,
  files: files(p),
}));

const results = loadResults(new Set(problems.map((p) => p.slug)));
const boards = Object.fromEntries(problems.map((p) => [p.slug, rankProblem(results[p.slug] ?? [], p.gradingHash)]));
const data: SiteData = { problems: problemData, boards, results, contributors: rankContributors(Object.values(boards)) };

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(data, null, 1)}\n`);
const solved = Object.values(boards).reduce((n, b) => n + b.length, 0);
console.log(`site data: ${problemData.length} problems, ${solved} passing designs, ${data.contributors.length} contributors -> ${relative(process.cwd(), OUT)}`);
