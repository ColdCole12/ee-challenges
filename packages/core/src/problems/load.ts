import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Spec } from "../spec/schema";
import { firstToken, spiceLines, tokens } from "../spice/lines";
import { PROBLEM_FILES, findProblemDirs, validateProblemDir, type Issue } from "./validate";

export interface LoadedProblem {
  slug: string;
  dir: string;
  spec: Spec;
  statement: string;
  harness: string;
  starter: string | null;
  reference: string | null;
  libraries: { name: string; text: string }[];
  /** Library subcircuits: lowercase name → port count. */
  libSubckts: Map<string, number>;
  /**
   * sha256 over everything that affects grading (spec.yaml, harness.cir and
   * the library files it uses). Statement edits don't change it.
   */
  gradingHash: string;
}

export class ProblemLoadError extends Error {
  constructor(
    readonly slug: string,
    readonly issues: Issue[],
  ) {
    super(`problem ${slug} is invalid:\n${issues.map((i) => `  ${i.file}${i.at ? ` (${i.at})` : ""}: ${i.message}`).join("\n")}`);
  }
}

const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n?/g, "\n");

/** Loads and validates one problem folder. Throws ProblemLoadError if it has any issue. */
export function loadProblem(problemsRoot: string, slug: string): LoadedProblem {
  const dir = join(problemsRoot, slug);
  const libDir = join(problemsRoot, "_lib");
  if (!existsSync(dir)) throw new ProblemLoadError(slug, [{ file: slug, message: "no such problem" }]);
  const check = validateProblemDir(dir, { libDir });
  if (check.issues.length || !check.spec) throw new ProblemLoadError(slug, check.issues);
  const spec = check.spec;

  const optional = (f: string) => (existsSync(join(dir, f)) ? read(join(dir, f)) : null);
  const libraries = (spec.library ?? []).map((name) => ({ name, text: read(join(libDir, `${name}.lib`)) }));
  const libSubckts = new Map<string, number>();
  for (const lib of libraries) {
    for (const line of spiceLines(lib.text)) {
      if (firstToken(line) !== ".subckt") continue;
      const t = tokens(line);
      const params = t.findIndex((x, i) => i > 1 && (x.includes("=") || x.toLowerCase() === "params:"));
      const ports = (params >= 0 ? t.slice(2, params) : t.slice(2)).length;
      if (t[1]) libSubckts.set(t[1].toLowerCase(), ports);
    }
  }

  const specText = read(join(dir, PROBLEM_FILES.spec));
  const harness = read(join(dir, PROBLEM_FILES.harness));
  const hash = createHash("sha256");
  hash.update(`spec\n${specText}\nharness\n${harness}\n`);
  for (const lib of libraries) hash.update(`lib ${lib.name}\n${lib.text}\n`);

  return {
    slug,
    dir,
    spec,
    statement: read(join(dir, PROBLEM_FILES.statement)),
    harness,
    starter: optional(PROBLEM_FILES.starter),
    reference: optional(PROBLEM_FILES.reference),
    libraries,
    libSubckts,
    gradingHash: hash.digest("hex"),
  };
}

export function loadAllProblems(problemsRoot: string): LoadedProblem[] {
  return findProblemDirs(problemsRoot).map((slug) => loadProblem(problemsRoot, slug));
}
