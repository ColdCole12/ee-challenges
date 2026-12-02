import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { ExprError, exprRefs, parseExpr } from "../expr";
import { SpecSchema, isDerived, type Spec } from "../spec/schema";
import { STATIC_METRICS, availableMetrics, isReservedMetric } from "../spec/metrics";
import { firstToken, spiceLines, tokens, type SpiceLine } from "../spice/lines";

export interface Issue {
  /** File the issue is about, relative to the problem folder. */
  file: string;
  message: string;
  /** Location inside the file: a YAML path like `constraints.0.metric`, or `line 12`. */
  at?: string;
}

export interface ProblemCheck {
  dir: string;
  slug: string;
  spec?: Spec;
  issues: Issue[];
}

export const PROBLEM_FILES = {
  statement: "problem.md",
  spec: "spec.yaml",
  harness: "harness.cir",
  starter: "starter.cir",
  referenceDir: "reference",
  reference: "reference/solution.cir",
  assetsDir: "assets",
} as const;

const ALLOWED_TOP = new Set(["problem.md", "spec.yaml", "harness.cir", "starter.cir", "reference", "assets"]);
const ALLOWED_REFERENCE = new Set(["solution.cir", "expected.json", "notes.md"]);
const ASSET_RE = /\.(png|jpe?g|svg|webp|gif)$/i;

/**
 * Directives a harness may not contain. The grader composes the deck: it adds
 * the DUT, the library models, the analyses from spec.yaml, its own control
 * block and `.end`. Harnesses are trusted, but keeping them to circuit + .meas
 * makes every problem graded the same way.
 */
const HARNESS_FORBIDDEN = new Set([
  ".control", ".endc", ".end", ".include", ".inc", ".lib",
  ".op", ".dc", ".ac", ".tran", ".noise", ".tf", ".pz", ".sens", ".disto", ".sp", ".four",
  ".save", ".print", ".plot", ".probe", ".title",
]);

// ── Spec parsing ────────────────────────────────────────────────────────────

export function parseSpec(yamlText: string): { spec?: Spec; issues: Issue[] } {
  const doc = parseDocument(yamlText, { uniqueKeys: true, prettyErrors: false });
  if (doc.errors.length > 0) {
    return { issues: doc.errors.map((e) => ({ file: PROBLEM_FILES.spec, message: `YAML: ${e.message}` })) };
  }
  const result = SpecSchema.safeParse(doc.toJS());
  if (!result.success) {
    return {
      issues: result.error.issues.map((i) => ({
        file: PROBLEM_FILES.spec,
        message: i.message,
        at: i.path.length ? i.path.join(".") : undefined,
      })),
    };
  }
  return { spec: result.data, issues: [] };
}

// ── Folder discovery ────────────────────────────────────────────────────────

/** Problem folders under `root`. Folders starting with `_` or `.` are shared assets or templates. */
export function findProblemDirs(root: string): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_") && !d.name.startsWith("."))
    .map((d) => d.name)
    .sort();
}

export function validateAllProblems(root: string): ProblemCheck[] {
  return findProblemDirs(root).map((name) => validateProblemDir(join(root, name), { libDir: join(root, "_lib") }));
}

// ── One problem ─────────────────────────────────────────────────────────────

export function validateProblemDir(dir: string, opts: { libDir: string }): ProblemCheck {
  const folder = dir.replace(/\\/g, "/").split("/").pop() ?? dir;
  const issues: Issue[] = [];
  const check: ProblemCheck = { dir, slug: folder, issues };

  checkLayout(dir, issues);

  const specPath = join(dir, PROBLEM_FILES.spec);
  if (!existsSync(specPath)) return check; // checkLayout already reported it
  const parsed = parseSpec(readFileSync(specPath, "utf8"));
  issues.push(...parsed.issues);
  const spec = parsed.spec;
  if (!spec) return check;
  check.spec = spec;

  if (spec.slug !== folder) {
    issues.push({ file: PROBLEM_FILES.spec, at: "slug", message: `slug "${spec.slug}" must equal the folder name "${folder}"` });
  }

  checkMetrics(spec, issues);
  checkAnalysisLinks(spec, issues);

  const libraries = loadLibraries(spec, opts.libDir, issues);
  checkPartModels(spec, libraries, issues);

  const harnessPath = join(dir, PROBLEM_FILES.harness);
  if (existsSync(harnessPath)) checkHarness(spec, readFileSync(harnessPath, "utf8"), issues);

  for (const file of [PROBLEM_FILES.starter, PROBLEM_FILES.reference]) {
    const p = join(dir, file);
    if (existsSync(p)) checkSubmissionShape(spec, file, readFileSync(p, "utf8"), issues);
  }
  if (spec.origin === "starter" && !existsSync(join(dir, PROBLEM_FILES.reference))) {
    issues.push({ file: PROBLEM_FILES.reference, message: "starter problems need a reference solution that passes" });
  }

  return check;
}

function checkLayout(dir: string, issues: Issue[]): void {
  for (const f of [PROBLEM_FILES.statement, PROBLEM_FILES.spec, PROBLEM_FILES.harness]) {
    const p = join(dir, f);
    if (!existsSync(p)) issues.push({ file: f, message: "required file is missing" });
    else if (readFileSync(p, "utf8").trim() === "") issues.push({ file: f, message: "file is empty" });
  }
  for (const entry of readdirSync(dir)) {
    if (!ALLOWED_TOP.has(entry)) {
      issues.push({ file: entry, message: `unexpected file; allowed: ${[...ALLOWED_TOP].join(", ")}` });
      continue;
    }
    const full = join(dir, entry);
    const isDir = statSync(full).isDirectory();
    if ((entry === "reference" || entry === "assets") !== isDir) {
      issues.push({ file: entry, message: isDir ? "expected a file, found a folder" : "expected a folder" });
      continue;
    }
    if (entry === "reference") {
      for (const f of readdirSync(full)) {
        if (!ALLOWED_REFERENCE.has(f)) issues.push({ file: `reference/${f}`, message: `unexpected file; allowed: ${[...ALLOWED_REFERENCE].join(", ")}` });
      }
    }
    if (entry === "assets") {
      for (const f of readdirSync(full)) {
        if (!ASSET_RE.test(f)) issues.push({ file: `assets/${f}`, message: "assets must be png, jpg, svg, webp or gif images" });
      }
    }
  }
}

function checkMetrics(spec: Spec, issues: Issue[]): void {
  const measured = new Set(Object.entries(spec.measurements).filter(([, m]) => !isDerived(m)).map(([n]) => n));
  const inputs = new Set<string>([...measured, ...STATIC_METRICS]);
  for (const [name, m] of Object.entries(spec.measurements)) {
    if (isReservedMetric(name)) {
      issues.push({ file: PROBLEM_FILES.spec, at: `measurements.${name}`, message: `"${name}" is a built-in metric name; rename the measurement` });
    }
    if (!isDerived(m)) continue;
    try {
      for (const ref of exprRefs(parseExpr(m.expr))) {
        if (!inputs.has(ref)) {
          issues.push({
            file: PROBLEM_FILES.spec,
            at: `measurements.${name}.expr`,
            message: `"${ref}" is not a .meas measurement or static metric (derived values can't use other derived values or yield)`,
          });
        }
      }
    } catch (e) {
      if (!(e instanceof ExprError)) throw e;
      issues.push({ file: PROBLEM_FILES.spec, at: `measurements.${name}.expr`, message: e.message });
    }
  }
  const known = availableMetrics(spec);
  spec.constraints.forEach((c, i) => {
    if (!known.has(c.metric)) issues.push({ file: PROBLEM_FILES.spec, at: `constraints.${i}.metric`, message: unknownMetric(c.metric, spec) });
  });
  spec.score.forEach((s, i) => {
    if (!known.has(s.metric)) issues.push({ file: PROBLEM_FILES.spec, at: `score.${i}.metric`, message: unknownMetric(s.metric, spec) });
  });
}

function unknownMetric(name: string, spec: Spec): string {
  const hint = name === "yield" && !spec.tolerance ? " (`yield` needs a tolerance block)" : "";
  return `unknown metric "${name}"${hint}; declare it under measurements or use a built-in metric`;
}

function checkAnalysisLinks(spec: Spec, issues: Issue[]): void {
  const declared = new Set(spec.analyses.map((a) => a.type));
  for (const [name, m] of Object.entries(spec.measurements)) {
    if (isDerived(m)) continue;
    if (!declared.has(m.analysis)) {
      issues.push({ file: PROBLEM_FILES.spec, at: `measurements.${name}.analysis`, message: `measurement uses a ${m.analysis} analysis that is not listed under analyses` });
    }
  }
  spec.plots.forEach((p, i) => {
    if (!declared.has(p.analysis)) {
      issues.push({ file: PROBLEM_FILES.spec, at: `plots.${i}.analysis`, message: `plot uses a ${p.analysis} analysis that is not listed under analyses` });
    }
  });
  const plotIds = spec.plots.map((p) => p.id);
  if (new Set(plotIds).size !== plotIds.length) issues.push({ file: PROBLEM_FILES.spec, at: "plots", message: "plot ids must be unique" });
}

interface Library {
  models: Set<string>;
  subckts: Set<string>;
}

function loadLibraries(spec: Spec, libDir: string, issues: Issue[]): Library {
  const lib: Library = { models: new Set(), subckts: new Set() };
  (spec.library ?? []).forEach((name, i) => {
    const p = join(libDir, `${name}.lib`);
    if (!existsSync(p)) {
      issues.push({ file: PROBLEM_FILES.spec, at: `library.${i}`, message: `problems/_lib/${name}.lib does not exist` });
      return;
    }
    for (const line of spiceLines(readFileSync(p, "utf8"))) {
      const t = tokens(line);
      const head = t[0]?.toLowerCase();
      if (head === ".model" && t[1]) lib.models.add(t[1].toLowerCase());
      if (head === ".subckt" && t[1]) lib.subckts.add(t[1].toLowerCase());
    }
  });
  return lib;
}

function checkPartModels(spec: Spec, lib: Library, issues: Issue[]): void {
  const allowed = spec.parts.allowed;
  for (const kind of ["D", "Q", "J", "M", "S"] as const) {
    allowed[kind]?.models.forEach((m, i) => {
      if (!lib.models.has(m.toLowerCase())) {
        issues.push({ file: PROBLEM_FILES.spec, at: `parts.allowed.${kind}.models.${i}`, message: `model "${m}" is not defined by any library listed under library` });
      }
    });
  }
  allowed.X?.subckts.forEach((s, i) => {
    if (!lib.subckts.has(s.toLowerCase())) {
      issues.push({ file: PROBLEM_FILES.spec, at: `parts.allowed.X.subckts.${i}`, message: `subcircuit "${s}" is not defined by any library listed under library` });
    }
  });
}

function checkHarness(spec: Spec, text: string, issues: Issue[]): void {
  const file = PROBLEM_FILES.harness;
  const lines = spiceLines(text);
  const dut = spec.interface.subckt.toLowerCase();
  const meas = new Map<string, string>();
  const sources = new Set<string>();
  let instantiatesDut = false;

  for (const line of lines) {
    const head = firstToken(line);
    const t = tokens(line);
    const at = `line ${line.line}`;
    if (HARNESS_FORBIDDEN.has(head)) {
      issues.push({ file, at, message: `${head} is not allowed in a harness; the grader adds analyses, the control block and .end from spec.yaml` });
    }
    if (head === ".subckt" && t[1]?.toLowerCase() === dut) {
      issues.push({ file, at, message: `the harness must not define ${spec.interface.subckt}; the submission does` });
    }
    if (head === ".meas" || head === ".measure") {
      const analysis = t[1]?.toLowerCase();
      const name = t[2]?.toLowerCase();
      if (analysis && name) meas.set(name, analysis);
      if (/\bparam\s*=/i.test(line.text)) {
        issues.push({ file, at, message: "PARAM= measurements break when the grader re-runs the circuit; declare a derived measurement with `expr:` in spec.yaml instead" });
      }
    }
    if (head.startsWith("x") && instanceSubckt(line) === dut) instantiatesDut = true;
    if (head.startsWith("v") || head.startsWith("i")) sources.add(head);
  }

  if (!instantiatesDut) issues.push({ file, message: `the harness never instantiates ${spec.interface.subckt} (expected a line like X1 ... ${spec.interface.subckt})` });

  for (const [name, m] of Object.entries(spec.measurements)) {
    if (isDerived(m)) continue;
    const found = meas.get(name);
    if (!found) issues.push({ file, message: `no ".meas ${m.analysis} ${name} ..." line for measurement "${name}"` });
    else if (found !== m.analysis) issues.push({ file, message: `measurement "${name}" is a ${found} .meas but spec.yaml says ${m.analysis}` });
  }

  for (const a of spec.analyses) {
    if (a.type === "dc" && !sources.has(a.source.toLowerCase())) {
      issues.push({ file: PROBLEM_FILES.spec, at: "analyses", message: `dc sweep source ${a.source} is not a V or I element in the harness` });
    }
  }
}

/** Subcircuit name of an X instance line: the last token before any `name=value` params. */
function instanceSubckt(line: SpiceLine): string | undefined {
  const t = tokens(line).slice(1);
  const params = t.findIndex((x) => x.includes("=") || x.toLowerCase() === "params:");
  const nodesAndName = params >= 0 ? t.slice(0, params) : t;
  return nodesAndName[nodesAndName.length - 1]?.toLowerCase();
}

/** Starter and reference netlists must define the interface subckt with the right number of ports. */
function checkSubmissionShape(spec: Spec, file: string, text: string, issues: Issue[]): void {
  const dut = spec.interface.subckt.toLowerCase();
  const def = spiceLines(text).find((l) => firstToken(l) === ".subckt" && tokens(l)[1]?.toLowerCase() === dut);
  if (!def) {
    issues.push({ file, message: `does not define .subckt ${spec.interface.subckt}` });
    return;
  }
  const rest = tokens(def).slice(2);
  const params = rest.findIndex((x) => x.includes("=") || x.toLowerCase() === "params:");
  const ports = params >= 0 ? rest.slice(0, params) : rest;
  const want = spec.interface.ports;
  if (ports.length !== want.length || ports.some((p, i) => p.toLowerCase() !== want[i]?.toLowerCase())) {
    issues.push({ file, at: `line ${def.line}`, message: `.subckt ${spec.interface.subckt} must have ports ${want.join(" ")} in that order (found ${ports.join(" ") || "none"})` });
  }
}
