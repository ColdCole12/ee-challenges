import { z } from "zod";

/**
 * The machine-readable contract for one challenge (problems/<slug>/spec.yaml).
 *
 * This Zod schema is the source of truth. `pnpm schema:gen` writes the JSON
 * Schema in schema/spec.schema.json from it (for editors and external tools),
 * and CI fails if that file is stale. Cross-field rules that JSON Schema can't
 * express live in the refinements below and in validateProblemDir().
 */

// ── Shared atoms ────────────────────────────────────────────────────────────

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** SPICE-safe identifier: subckt, port and model names. */
export const SPICE_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Metric names are lowercase because ngspice lowercases .meas results. */
export const METRIC_RE = /^[a-z][a-z0-9_]*$/;
/** A plotted vector expression such as vdb(out), vp(out), i(vsupply). */
export const VECTOR_EXPR_RE = /^[A-Za-z0-9_().,#:+\-*/ ]{1,64}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const slug = z.string().min(3).max(64).regex(SLUG_RE, "kebab-case: lowercase letters, digits and single hyphens");
const spiceIdent = z.string().min(1).max(32).regex(SPICE_IDENT_RE, "letters, digits and _ ; must not start with a digit");
const metricName = z.string().min(1).max(40).regex(METRIC_RE, "lowercase letters, digits and _ ; must start with a letter");
const positive = z.number().positive();

export const TAGS = [
  "analog",
  "passive",
  "filters",
  "amplifiers",
  "op-amps",
  "transistors",
  "oscillators",
  "power",
  "regulators",
  "tolerance",
  "digital-logic",
  "rf",
] as const;
export type Tag = (typeof TAGS)[number];

export const E_SERIES = ["E3", "E6", "E12", "E24", "E48", "E96", "E192"] as const;
export type ESeries = (typeof E_SERIES)[number];

export const ANALYSIS_TYPES = ["op", "dc", "ac", "tran"] as const;
export type AnalysisType = (typeof ANALYSIS_TYPES)[number];
/** Analyses whose results .meas can read (ngspice has no `.meas op`). */
export const MEAS_ANALYSES = ["dc", "ac", "tran"] as const;

// ── Parts ───────────────────────────────────────────────────────────────────

const maxCount = z.int().min(1).max(500).optional().describe("Most elements of this kind the DUT may contain.");

/** R, C, L: plain values, optionally restricted to an E-series and a range. */
const passiveRule = z
  .strictObject({
    max_count: maxCount,
    series: z.enum(E_SERIES).optional().describe("Every value must be a preferred number of this series (any decade)."),
    min: positive.optional().describe("Smallest allowed value, in base SI units (ohm, farad, henry)."),
    max: positive.optional().describe("Largest allowed value, in base SI units."),
  })
  .refine((r) => r.min === undefined || r.max === undefined || r.min <= r.max, { message: "min must be <= max" });

/** D, Q, J, M, S: semiconductor or switch elements that must use a provided model. */
const modelledRule = z.strictObject({
  max_count: maxCount,
  models: z.array(spiceIdent).min(1).describe("Model names the DUT may reference. They must be defined in a library file listed under `library`."),
});

/** X: instances of provided subcircuits (for example a generic op-amp macromodel). */
const subcktRule = z.strictObject({
  max_count: maxCount,
  subckts: z.array(spiceIdent).min(1).describe("Subcircuit names the DUT may instantiate. They must be defined in a library file listed under `library`."),
});

/** V, I: DC sources inside the DUT (bias only). */
const sourceRule = z
  .strictObject({
    max_count: maxCount,
    min: z.number().optional().describe("Lowest allowed DC value."),
    max: z.number().optional().describe("Highest allowed DC value."),
  })
  .refine((r) => r.min === undefined || r.max === undefined || r.min <= r.max, { message: "min must be <= max" });

/** E, G: ideal controlled sources. Off unless a problem opts in. */
const idealRule = z.strictObject({ max_count: maxCount });

export const PART_KINDS = ["R", "C", "L", "D", "Q", "J", "M", "S", "X", "V", "I", "E", "G"] as const;
export type PartKind = (typeof PART_KINDS)[number];

const allowedParts = z
  .strictObject({
    R: passiveRule.optional(),
    C: passiveRule.optional(),
    L: passiveRule.optional(),
    D: modelledRule.optional(),
    Q: modelledRule.optional(),
    J: modelledRule.optional(),
    M: modelledRule.optional(),
    S: modelledRule.optional(),
    X: subcktRule.optional(),
    V: sourceRule.optional(),
    I: sourceRule.optional(),
    E: idealRule.optional().describe("Voltage-controlled voltage source. Usually left out: it makes an ideal amplifier."),
    G: idealRule.optional().describe("Voltage-controlled current source."),
  })
  .refine((a) => Object.keys(a).length > 0, { message: "allow at least one part kind" });

const parts = z.strictObject({
  allowed: allowedParts.describe("Element kinds the DUT may use, keyed by SPICE element letter. Anything not listed is rejected."),
  max_total: z.int().min(1).max(1000).optional().describe("Most elements in the DUT overall."),
});

// ── Analyses ────────────────────────────────────────────────────────────────

const opAnalysis = z.strictObject({ type: z.literal("op") });

const dcAnalysis = z
  .strictObject({
    type: z.literal("dc"),
    source: spiceIdent.describe("Harness source to sweep, e.g. VIN."),
    start: z.number(),
    stop: z.number(),
    step: positive,
  })
  .refine((a) => Math.abs(a.stop - a.start) / a.step <= 100_000, { message: "dc sweep has too many points" });

const acAnalysis = z
  .strictObject({
    type: z.literal("ac"),
    sweep: z.enum(["dec", "oct", "lin"]),
    points: z.int().min(1).max(1000).describe("Points per decade/octave, or total points for lin."),
    fstart: positive.describe("Start frequency in Hz."),
    fstop: positive.describe("Stop frequency in Hz."),
  })
  .refine((a) => a.fstop > a.fstart, { message: "fstop must be greater than fstart" });

const tranAnalysis = z
  .strictObject({
    type: z.literal("tran"),
    step: positive.describe("Print step in seconds."),
    stop: positive.describe("Stop time in seconds."),
    start: z.number().min(0).optional().describe("Time before which no data is saved."),
    max_step: positive.optional().describe("Largest internal timestep."),
    uic: z.boolean().optional().describe("Use initial conditions instead of an operating point."),
  })
  .refine((a) => a.stop > a.step, { message: "stop must be greater than step" })
  .refine((a) => a.start === undefined || a.start < a.stop, { message: "start must be before stop" })
  .refine((a) => a.stop / a.step <= 1_000_000, { message: "tran has too many points" });

const analysis = z.discriminatedUnion("type", [opAnalysis, dcAnalysis, acAnalysis, tranAnalysis]);

// ── Measurements, constraints, score ────────────────────────────────────────

const unit = z.string().max(16).describe("Display unit, e.g. Hz, dB, V, %, or empty for unitless.");
const label = z.string().min(1).max(60).optional();

/** Read by a `.meas <analysis> <name> ...` line in the harness. */
const measuredValue = z.strictObject({
  analysis: z.enum(MEAS_ANALYSES).describe("Analysis whose results the harness .meas line reads."),
  unit,
  label,
});

/**
 * Computed by the grader from other values in the same run, e.g. `abs(f3db - 1000)`.
 * (ngspice's own `.meas ... PARAM=` breaks when the grader re-runs the circuit
 * for Monte Carlo, so derived values live here instead.)
 */
const derivedValue = z.strictObject({
  expr: z.string().min(1).max(200).describe("Arithmetic on .meas results and static metrics: + - * / ^, abs, min, max, sqrt, log10, ln, exp."),
  unit,
  label,
});

const measurement = z.union([measuredValue, derivedValue]);

const constraint = z
  .strictObject({
    id: metricName.describe("Stable id for this check."),
    metric: metricName.describe("A measurement name, a static metric (part_count, count_r, ...) or `yield`."),
    min: z.number().optional(),
    max: z.number().optional(),
    label: z.string().min(1).max(80).optional(),
  })
  .refine((c) => c.min !== undefined || c.max !== undefined, { message: "a constraint needs min, max or both" })
  .refine((c) => c.min === undefined || c.max === undefined || c.min <= c.max, { message: "min must be <= max" });

const scoreObjective = z.strictObject({
  metric: metricName,
  direction: z.enum(["min", "max"]),
  label: z.string().min(1).max(60).optional(),
});

// ── Tolerance (Monte Carlo) ─────────────────────────────────────────────────

const fraction = z.number().gt(0).max(0.5);

const tolerance = z.strictObject({
  runs: z.int().min(10).max(1000).describe("Number of perturbed simulations."),
  seed: z.int().min(0).max(2 ** 31 - 1).describe("Fixed seed so grading is deterministic."),
  distribution: z.enum(["uniform", "gaussian"]).describe("uniform: ±spread; gaussian: spread is 3 sigma."),
  spread: z
    .strictObject({ R: fraction.optional(), C: fraction.optional(), L: fraction.optional() })
    .refine((s) => Object.keys(s).length > 0, { message: "give a spread for at least one part kind" })
    .describe("Relative tolerance per part kind, e.g. R: 0.05 for ±5%."),
  yield_min: z.number().gt(0).max(1).describe("Fraction of runs that must pass every constraint."),
});

// ── Plots ───────────────────────────────────────────────────────────────────

const plot = z.strictObject({
  id: metricName,
  analysis: z.enum(["dc", "ac", "tran"]),
  title: z.string().min(1).max(60),
  x_scale: z.enum(["lin", "log"]).optional().describe("Defaults to log for ac, lin otherwise."),
  traces: z
    .array(
      z.strictObject({
        expr: z.string().regex(VECTOR_EXPR_RE, "vector expression like vdb(out)"),
        label: z.string().min(1).max(40),
        unit: z.string().max(16),
        axis: z.enum(["left", "right"]).optional(),
      }),
    )
    .min(1)
    .max(4),
});

// ── The spec ────────────────────────────────────────────────────────────────

export const SpecSchema = z
  .strictObject({
    slug: slug.describe("Must equal the folder name."),
    title: z.string().min(5).max(100),
    summary: z.string().min(10).max(200).describe("One line shown on cards."),
    version: z.int().min(1).describe("Bump when grading changes. Results store the version they were graded on."),
    published: z.string().regex(ISO_DATE_RE, "YYYY-MM-DD").describe("Date first published (UTC)."),
    verifier: z.enum(["ngspice"]).describe("Which verifier grades this problem."),
    origin: z.enum(["starter", "open"]).describe("starter: practice problem with a known baseline; open: a real open problem."),
    difficulty: z.int().min(1).max(5),
    tags: z.array(z.enum(TAGS)).min(1).max(6),
    authors: z.array(z.string().min(1).max(39)).max(10).optional().describe("GitHub handles of the problem authors."),
    source: z
      .strictObject({ name: z.string().min(1).max(120), url: z.url().optional() })
      .optional()
      .describe("Attribution when the problem comes from somewhere else."),
    prize: z.string().max(280).optional().describe("Display-only prize note. No payments are handled."),

    interface: z
      .strictObject({
        subckt: spiceIdent.describe("Name of the subcircuit the submission must define."),
        ports: z.array(spiceIdent).min(1).max(16).describe("Port names, in order."),
      })
      .refine((i) => new Set(i.ports.map((p) => p.toLowerCase())).size === i.ports.length, { message: "port names must be unique" }),
    library: z
      .array(slug)
      .max(8)
      .optional()
      .describe("Shared model files from problems/_lib/<name>.lib, made available to the DUT and harness."),
    parts,
    analyses: z
      .array(analysis)
      .min(1)
      .max(4)
      .refine((a) => new Set(a.map((x) => x.type)).size === a.length, { message: "each analysis type may appear once" }),
    measurements: z
      .record(metricName, measurement)
      .describe("Named values: measured by a harness .meas line (`analysis`) or derived from other values (`expr`)."),
    constraints: z
      .array(constraint)
      .min(1)
      .max(20)
      .refine((c) => new Set(c.map((x) => x.id)).size === c.length, { message: "constraint ids must be unique" })
      .describe("Hard pass/fail checks. Every one must pass for a submission to be accepted."),
    score: z
      .array(scoreObjective)
      .max(4)
      .refine((s) => new Set(s.map((x) => x.metric)).size === s.length, { message: "score metrics must be unique" })
      .default([])
      .describe("Ranking among passing submissions, compared in order; the earliest submission wins a full tie."),
    tolerance: tolerance.optional(),
    plots: z.array(plot).max(6).default([]),
    limits: z
      .strictObject({ wall_seconds: z.int().min(1).max(60).default(30) })
      .default({ wall_seconds: 30 }),
  })
  .describe("A challenge spec (problems/<slug>/spec.yaml).");

export type Spec = z.output<typeof SpecSchema>;
export type SpecInput = z.input<typeof SpecSchema>;
export type Analysis = Spec["analyses"][number];
export type Constraint = Spec["constraints"][number];
export type ScoreObjective = Spec["score"][number];
export type Measurement = Spec["measurements"][string];
export type MeasuredValue = z.output<typeof measuredValue>;
export type DerivedValue = z.output<typeof derivedValue>;
export function isDerived(m: Measurement): m is DerivedValue {
  return "expr" in m;
}
