import {
  PLOT_FILE,
  composeDeck,
  decimate,
  evaluate,
  formatQuantity,
  measuredNames,
  monteCarloRuns,
  parseNgspiceOutput,
  parseWrdata,
  roundSig,
  sanitizeSubmission,
  type GradeResult,
  type Plot,
  type ScoreEntry,
  type Spec,
} from "@repo/core";
import type { LoadedProblem } from "@repo/core/problems";
import { DEFAULT_LIMITS, type GraderEnv } from "./config";
import { runNgspice } from "./ngspice";
import type { Limits } from "./sandbox";

/**
 * Grades one netlist against one problem: sanitize → compose deck → simulate
 * in the sandbox → parse → evaluate. Problems with the submission end as
 * "rejected" or "failed"; only faults in the grader itself end as "error".
 */
export async function gradeSubmission(problem: LoadedProblem, netlist: string, env: GraderEnv): Promise<GradeResult> {
  const started = Date.now();
  const spec = problem.spec;
  const base: Omit<GradeResult, "status" | "summary"> = {
    problem: { slug: problem.slug, version: spec.version, hash: problem.gradingHash },
    grader: { version: env.graderVersion, ngspice: env.ngspiceVersion },
    rejections: [],
    static: null,
    measurements: {},
    constraints: [],
    tolerance: null,
    score: null,
    plots: [],
    log: "",
    elapsedMs: 0,
  };
  const finish = (r: Omit<GradeResult, "elapsedMs">): GradeResult => ({ ...r, elapsedMs: Date.now() - started });

  const clean = sanitizeSubmission(netlist, { spec, libSubckts: problem.libSubckts });
  if (!clean.ok) {
    const first = clean.errors[0]!;
    return finish({
      ...base,
      status: "rejected",
      summary: `Rejected: ${first.line ? `line ${first.line}: ` : ""}${first.message}`,
      rejections: clean.errors,
    });
  }

  try {
    const perturbations = spec.tolerance ? monteCarloRuns(clean.dut, spec.tolerance) : [];
    const deck = composeDeck({ spec, slug: problem.slug, harness: problem.harness, libraries: problem.libraries, dut: clean.dut, perturbations });
    const limits: Limits = {
      wallMs: spec.limits.wall_seconds * 1000,
      cpuSeconds: spec.limits.wall_seconds,
      memoryBytes: DEFAULT_LIMITS.memoryBytes,
      fileBytes: DEFAULT_LIMITS.fileBytes,
      stdoutBytes: DEFAULT_LIMITS.stdoutBytes,
    };
    const run = await runNgspice(deck, env, limits, spec.plots.map((p) => PLOT_FILE(p.id)));
    const parsed = parseNgspiceOutput(run.stdout, measuredNames(spec), 1 + perturbations.length);
    const evaluation = evaluate(spec, clean.metrics, parsed.runs);
    const log = scrub([...parsed.diagnostics, ...run.stderr.split("\n").filter(Boolean).slice(0, 20)].join("\n")).slice(0, 16 * 1024);

    let status: GradeResult["status"] = evaluation.passed ? "passed" : "failed";
    let summary = evaluation.passed ? `Passed${scoreText(evaluation.score)}` : `Failed: ${evaluation.reason ?? "a constraint was not met"}`;
    if (!parsed.completed) {
      status = "failed";
      summary = run.timedOut
        ? `Failed: the simulation hit the ${spec.limits.wall_seconds} s time limit`
        : run.truncated
          ? "Failed: the simulator produced more output than allowed"
          : "Failed: the simulation did not finish (see the simulator log)";
    }

    return finish({
      ...base,
      status,
      summary,
      static: clean.metrics,
      measurements: evaluation.measurements,
      constraints: evaluation.constraints,
      tolerance: evaluation.tolerance,
      score: status === "passed" ? evaluation.score : null,
      plots: buildPlots(spec, run.files),
      log,
    });
  } catch (e) {
    return finish({ ...base, status: "error", summary: "Error: the grader failed; this is not your netlist's fault", log: String(e).slice(0, 2000) });
  }
}

function scoreText(score: ScoreEntry[] | null): string {
  if (!score?.length) return "";
  return ` · ${score.map((s) => `${s.label} ${formatQuantity(s.value, s.unit ?? "", 6)}`).join(", ")}`;
}

function buildPlots(spec: Spec, files: Record<string, string>): Plot[] {
  const plots: Plot[] = [];
  for (const p of spec.plots) {
    const text = files[PLOT_FILE(p.id)];
    const exprs = p.traces.map((t) => t.expr);
    const data = text ? parseWrdata(text, exprs) : null;
    if (!data) continue;
    const d = decimate(data, 2000);
    const sweep = spec.analyses.find((a) => a.type === p.analysis);
    const x = {
      ac: { label: "Frequency", unit: "Hz" },
      tran: { label: "Time", unit: "s" },
      dc: { label: sweep?.type === "dc" ? `${sweep.source} sweep` : "Sweep", unit: sweep?.type === "dc" && sweep.source[0]?.toUpperCase() === "I" ? "A" : "V" },
    }[p.analysis];
    plots.push({
      id: p.id,
      title: p.title,
      analysis: p.analysis,
      xScale: p.x_scale ?? (p.analysis === "ac" ? "log" : "lin"),
      xLabel: x.label,
      xUnit: x.unit,
      x: d.x.map((v) => roundSig(v)),
      series: p.traces.map((t) => ({
        expr: t.expr,
        label: t.label,
        unit: t.unit,
        axis: t.axis ?? "left",
        y: d.columns[t.expr]!.map((v) => roundSig(v)),
      })),
    });
  }
  return plots;
}

/** Removes host paths from simulator messages. */
function scrub(s: string): string {
  return s.replace(/\/tmp\/job-[A-Za-z0-9]+/g, "<job>").replace(/\/job\//g, "");
}
