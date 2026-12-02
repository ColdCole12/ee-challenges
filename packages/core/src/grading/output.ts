import { roundSig } from "../netlist/values";
import { MARK } from "./deck";

export interface ParsedOutput {
  /** Per run (0 = nominal), each declared .meas name → value, or null if it failed or never printed. */
  runs: Record<string, number | null>[];
  /** True when ngspice reached the end of the control block. */
  completed: boolean;
  /** Error and warning lines worth showing the user (deduplicated, capped). */
  diagnostics: string[];
}

const MEAS_LINE = /^\s*([a-z][a-z0-9_]*)\s+=\s+(\S+)/i;
const DIAG_LINE = /^\s*(error|warning|fatal|doanalyses|.*\bfailed\b|.*timestep too small)/i;

/**
 * Splits ngspice's stdout at the grader's echo markers and reads the
 * `name = value` lines .meas prints. Only names declared in the spec are
 * read, so nothing a netlist could make ngspice print is mistaken for a
 * result. Values are rounded to 6 significant figures (ngspice prints 6).
 */
export function parseNgspiceOutput(stdout: string, measNames: string[], expectedRuns: number): ParsedOutput {
  const wanted = new Set(measNames.map((n) => n.toLowerCase()));
  const runs: Record<string, number | null>[] = [];
  const diagnostics: string[] = [];
  const seen = new Set<string>();
  let current: Record<string, number | null> | null = null;
  let inMeasBlock = false;
  let completed = false;

  for (const raw of stdout.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const marker = /^@@grader run (\d+)$/.exec(line.trim());
    if (marker) {
      current = Object.fromEntries([...wanted].map((n) => [n, null]));
      runs[Number(marker[1])] = current;
      inMeasBlock = false;
      continue;
    }
    if (line.trim() === MARK.done) {
      completed = true;
      current = null;
      continue;
    }
    if (/^\s*Measurements for .+ Analysis\s*$/i.test(line)) {
      inMeasBlock = true;
      continue;
    }
    const m = inMeasBlock ? MEAS_LINE.exec(line) : null;
    if (m && current) {
      const name = m[1]!.toLowerCase();
      if (wanted.has(name)) {
        const v = m[2]!.toLowerCase() === "failed" ? null : Number(m[2]);
        current[name] = v === null || !Number.isFinite(v) ? null : roundSig(v);
        continue;
      }
    }
    if (DIAG_LINE.test(line) && diagnostics.length < 40) {
      const key = line.trim();
      if (!seen.has(key)) {
        seen.add(key);
        diagnostics.push(key.slice(0, 300));
      }
    }
  }

  // Runs that never started (crash or time limit) count as all-failed.
  for (let i = 0; i < expectedRuns; i++) runs[i] ??= Object.fromEntries([...wanted].map((n) => [n, null]));
  return { runs: runs.slice(0, expectedRuns), completed: completed && runs.length >= expectedRuns, diagnostics };
}

export interface PlotData {
  x: number[];
  columns: Record<string, number[]>;
}

/**
 * Reads a wrdata file written with wr_singlescale + wr_vecnames: a header of
 * names, then rows of numbers (scale first). Returns null if the shape is
 * off (for example a complex AC vector, which writes two columns).
 */
export function parseWrdata(text: string, exprs: string[]): PlotData | null {
  const rows = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  if (rows.length < 2) return null;
  const width = exprs.length + 1;
  const x: number[] = [];
  const cols: number[][] = exprs.map(() => []);
  for (const row of rows.slice(1)) {
    const nums = row.split(/\s+/).map(Number);
    if (nums.length !== width || nums.some((n) => !Number.isFinite(n))) return null;
    x.push(nums[0]!);
    exprs.forEach((_, i) => cols[i]!.push(nums[i + 1]!));
  }
  return { x, columns: Object.fromEntries(exprs.map((e, i) => [e, cols[i]!])) };
}

/** Keeps at most `max` points, evenly spaced by index, always including the first and last. */
export function decimate(data: PlotData, max = 2000): PlotData {
  const n = data.x.length;
  if (n <= max) return data;
  const idx = Array.from({ length: max }, (_, i) => Math.round((i * (n - 1)) / (max - 1)));
  return {
    x: idx.map((i) => data.x[i]!),
    columns: Object.fromEntries(Object.entries(data.columns).map(([k, v]) => [k, idx.map((i) => v[i]!)])),
  };
}
