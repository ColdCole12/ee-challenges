import { PART_KINDS, type Spec } from "./schema";

/**
 * Metrics the grader computes from the netlist itself, without simulating.
 * Constraints and score objectives may use these next to .meas results.
 */
export const STATIC_METRICS = ["part_count", ...PART_KINDS.map((k) => `count_${k.toLowerCase()}`)] as const;

/** Available only when the spec has a `tolerance` block: fraction of Monte Carlo runs that pass. */
export const YIELD_METRIC = "yield";

/** Every metric name a constraint or score objective in this spec may refer to. */
export function availableMetrics(spec: Pick<Spec, "measurements" | "tolerance">): Set<string> {
  const names = new Set<string>([...STATIC_METRICS, ...Object.keys(spec.measurements)]);
  if (spec.tolerance) names.add(YIELD_METRIC);
  return names;
}

export function isReservedMetric(name: string): boolean {
  return name === YIELD_METRIC || (STATIC_METRICS as readonly string[]).includes(name);
}
