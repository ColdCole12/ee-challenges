import { evalExpr, parseExpr, type ExprNode } from "../expr";
import type { StaticMetrics } from "../netlist/sanitize";
import { roundSig } from "../netlist/values";
import { isDerived, type Spec } from "../spec/schema";
import { YIELD_METRIC } from "../spec/metrics";
import type { ConstraintResult, ScoreEntry, ToleranceResult } from "./result";

export interface Evaluation {
  passed: boolean;
  /** Nominal values: .meas results plus derived values. */
  measurements: Record<string, number | null>;
  constraints: ConstraintResult[];
  tolerance: ToleranceResult | null;
  score: ScoreEntry[] | null;
  /** First reason for failing, for the one-line summary. */
  reason?: string;
}

/**
 * Turns raw .meas values into a verdict.
 *
 * `runs[0]` is the nominal simulation; `runs[1..]` are Monte Carlo samples
 * (only when the spec has a tolerance block). Derived values are computed per
 * run. Every constraint is checked on the nominal run; with a tolerance block,
 * a run "passes" when all non-yield constraints hold, and the yield is the
 * fraction of Monte Carlo runs that pass.
 */
export function evaluate(spec: Spec, metrics: StaticMetrics, runs: Record<string, number | null>[]): Evaluation {
  const derived = Object.entries(spec.measurements)
    .filter(([, m]) => isDerived(m))
    .map(([name, m]) => [name, parseExpr((m as { expr: string }).expr)] as [string, ExprNode]);

  const complete = (raw: Record<string, number | null>): Record<string, number | null> => {
    const values: Record<string, number | null> = { ...raw };
    const env = { ...metrics, ...raw };
    for (const [name, node] of derived) {
      const v = evalExpr(node, env);
      values[name] = v === null ? null : roundSig(v);
    }
    return values;
  };

  const nominal = complete(runs[0] ?? {});
  const unitOf = (metric: string) => {
    const m = spec.measurements[metric];
    // Yield is a fraction (0.995); the UI formats it as a percentage.
    return m ? m.unit : "";
  };
  const labelOf = (metric: string) => spec.measurements[metric]?.label ?? metric.replace(/_/g, " ");
  const lookup = (metric: string, values: Record<string, number | null>, yieldValue: number | null): number | null =>
    metric === YIELD_METRIC ? yieldValue : metric in metrics ? (metrics[metric as keyof StaticMetrics] ?? null) : (values[metric] ?? null);

  const runConstraints = spec.constraints.filter((c) => c.metric !== YIELD_METRIC);
  const passesAll = (values: Record<string, number | null>) => runConstraints.every((c) => within(lookup(c.metric, values, null), c.min, c.max));

  // ── Monte Carlo ───────────────────────────────────────────────────────────
  let tolerance: ToleranceResult | null = null;
  let yieldValue: number | null = null;
  if (spec.tolerance) {
    const samples = runs.slice(1).map(complete);
    const passing = samples.filter(passesAll).length;
    yieldValue = samples.length ? roundSig(passing / samples.length) : 0;
    const ranges: ToleranceResult["ranges"] = {};
    for (const name of Object.keys(spec.measurements)) {
      const vals = samples.map((s) => s[name] ?? null);
      const ok = vals.filter((v): v is number => v !== null);
      ranges[name] = { min: ok.length ? Math.min(...ok) : null, max: ok.length ? Math.max(...ok) : null, failed: vals.length - ok.length };
    }
    tolerance = {
      runs: samples.length,
      passing,
      yield: yieldValue,
      required: spec.tolerance.yield_min,
      distribution: spec.tolerance.distribution,
      ranges,
    };
  }

  // ── Constraints ───────────────────────────────────────────────────────────
  const constraints: ConstraintResult[] = spec.constraints.map((c) => {
    const value = lookup(c.metric, nominal, yieldValue);
    return {
      id: c.id,
      label: c.label ?? labelOf(c.metric),
      metric: c.metric,
      unit: unitOf(c.metric),
      value,
      ...(c.min !== undefined && { min: c.min }),
      ...(c.max !== undefined && { max: c.max }),
      pass: within(value, c.min, c.max),
      ...(value === null && { note: "measurement failed" }),
    };
  });
  if (spec.tolerance) {
    const req = spec.tolerance.yield_min;
    constraints.push({
      id: "tolerance_yield",
      label: `Monte Carlo yield at least ${roundSig(req * 100, 4)}%`,
      metric: YIELD_METRIC,
      unit: "",
      value: yieldValue,
      min: req,
      pass: within(yieldValue, req, undefined),
    });
  }

  const firstFail = constraints.find((c) => !c.pass);
  let passed = !firstFail;
  let reason = firstFail ? `${firstFail.label}: ${firstFail.value === null ? "measurement failed" : "out of range"}` : undefined;

  // ── Score ─────────────────────────────────────────────────────────────────
  let score: ScoreEntry[] | null = null;
  if (passed) {
    score = [];
    for (const o of spec.score) {
      const value = lookup(o.metric, nominal, yieldValue);
      if (value === null) {
        passed = false;
        reason = `score metric ${o.metric} could not be measured`;
        score = null;
        break;
      }
      score.push({ metric: o.metric, label: o.label ?? labelOf(o.metric), unit: unitOf(o.metric), direction: o.direction, value });
    }
  }

  return { passed, measurements: nominal, constraints, tolerance, score, reason };
}

function within(v: number | null, min: number | undefined, max: number | undefined): boolean {
  if (v === null) return false;
  if (min !== undefined && v < min) return false;
  if (max !== undefined && v > max) return false;
  return true;
}

/**
 * Orders two passing results for a leaderboard: negative if `a` ranks above
 * `b`. Objectives compare in order; equal scores return 0 (callers then
 * break the tie by submission time, earliest first).
 */
export function compareScores(a: Pick<ScoreEntry, "value" | "direction">[], b: Pick<ScoreEntry, "value" | "direction">[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.value === y.value) continue;
    const better = x.direction === "min" ? x.value < y.value : x.value > y.value;
    return better ? -1 : 1;
  }
  return 0;
}
