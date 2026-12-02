import type { Rejection, StaticMetrics } from "../netlist/sanitize";

export type GradeStatus = "passed" | "failed" | "rejected" | "error";

export interface ConstraintResult {
  id: string;
  label: string;
  metric: string;
  unit: string;
  value: number | null;
  min?: number;
  max?: number;
  pass: boolean;
  /** Why it failed when there's no value, e.g. "measurement failed". */
  note?: string;
}

export interface ToleranceResult {
  runs: number;
  passing: number;
  yield: number;
  required: number;
  distribution: "uniform" | "gaussian";
  /** Spread of each measured value across the Monte Carlo runs. */
  ranges: Record<string, { min: number | null; max: number | null; failed: number }>;
}

export interface ScoreEntry {
  metric: string;
  label: string;
  unit: string;
  direction: "min" | "max";
  value: number;
}

export interface PlotSeries {
  expr: string;
  label: string;
  unit: string;
  axis: "left" | "right";
  y: number[];
}

export interface Plot {
  id: string;
  title: string;
  analysis: "dc" | "ac" | "tran";
  xScale: "lin" | "log";
  xLabel: string;
  xUnit: string;
  x: number[];
  series: PlotSeries[];
}

export interface GradeResult {
  status: GradeStatus;
  /** One line for lists and notifications. */
  summary: string;
  problem: { slug: string; version: number; hash: string };
  grader: { version: string; ngspice: string };
  rejections: Rejection[];
  static: StaticMetrics | null;
  /** Nominal-run values of every measurement (.meas and derived). */
  measurements: Record<string, number | null>;
  constraints: ConstraintResult[];
  tolerance: ToleranceResult | null;
  /** Present only when status is "passed". */
  score: ScoreEntry[] | null;
  plots: Plot[];
  /** Simulator diagnostics, trimmed. */
  log: string;
  /** Wall time. Not part of the deterministic result. */
  elapsedMs: number;
}

/** The fields that must be identical for the same netlist and problem version. */
export function deterministicPart(r: GradeResult) {
  return {
    status: r.status,
    problem: r.problem,
    static: r.static,
    measurements: r.measurements,
    constraints: r.constraints.map(({ id, value, pass }) => ({ id, value, pass })),
    tolerance: r.tolerance && { runs: r.tolerance.runs, passing: r.tolerance.passing, yield: r.tolerance.yield },
    score: r.score?.map(({ metric, value }) => ({ metric, value })) ?? null,
  };
}
