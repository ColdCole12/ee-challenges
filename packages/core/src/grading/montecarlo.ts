import type { Spec } from "../spec/schema";
import type { CanonicalDut } from "../netlist/sanitize";

/** mulberry32: small, fast, well-distributed 32-bit PRNG. Same seed → same sequence on every platform. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One Monte Carlo run: element name (lowercase) → perturbed value. */
export type Perturbation = Map<string, number>;

/**
 * Perturbed values for every run. Elements of the kinds listed in
 * `tolerance.spread` get an independent factor per run:
 *   uniform:  1 + s·(2u − 1)            in [1 − s, 1 + s]
 *   gaussian: 1 + (s/3)·z, truncated     σ = s/3, clipped to ±s
 * Draws happen in element order, run by run, so the same netlist and the
 * same seed always give the same samples.
 */
export function monteCarloRuns(dut: CanonicalDut, tolerance: NonNullable<Spec["tolerance"]>): Perturbation[] {
  const rand = mulberry32(tolerance.seed);
  const gauss = () => {
    // Box–Muller; u1 in (0, 1] so log() is finite.
    const u1 = 1 - rand();
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
  const spread = tolerance.spread as Partial<Record<string, number>>;
  const targets = dut.elements.filter((e) => e.value !== undefined && spread[e.kind] !== undefined);
  const runs: Perturbation[] = [];
  for (let i = 0; i < tolerance.runs; i++) {
    const p: Perturbation = new Map();
    for (const e of targets) {
      const s = spread[e.kind]!;
      const factor =
        tolerance.distribution === "uniform" ? 1 + s * (2 * rand() - 1) : 1 + Math.max(-s, Math.min(s, (s / 3) * gauss()));
      p.set(e.name.toLowerCase(), e.value! * factor);
    }
    runs.push(p);
  }
  return runs;
}
