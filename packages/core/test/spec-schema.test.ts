import { describe, expect, it } from "vitest";
import { SpecSchema } from "../src/spec/schema";
import { availableMetrics } from "../src/spec/metrics";
import { minimalSpec } from "./helpers";

function parse(patch: (s: Record<string, any>) => void) {
  const s = minimalSpec() as Record<string, any>;
  patch(s);
  return SpecSchema.safeParse(s);
}

function messages(r: ReturnType<typeof parse>): string {
  return r.success ? "" : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
}

describe("SpecSchema", () => {
  it("accepts a minimal spec and fills defaults", () => {
    const r = SpecSchema.safeParse(minimalSpec());
    expect(r.success, messages(r as any)).toBe(true);
    if (!r.success) return;
    expect(r.data.score).toEqual([]);
    expect(r.data.plots).toEqual([]);
    expect(r.data.limits).toEqual({ wall_seconds: 30 });
  });

  it("rejects unknown keys at any level", () => {
    expect(parse((s) => (s.status = "open")).success).toBe(false);
    expect(parse((s) => (s.interface.extra = 1)).success).toBe(false);
    expect(parse((s) => (s.parts.allowed.R.tolerance = 0.05)).success).toBe(false);
  });

  it.each([
    ["uppercase slug", (s: any) => (s.slug = "RC-Lowpass")],
    ["slug with double hyphen", (s: any) => (s.slug = "rc--lowpass")],
    ["bad date", (s: any) => (s.published = "02/12/2026")],
    ["version 0", (s: any) => (s.version = 0)],
    ["difficulty 6", (s: any) => (s.difficulty = 6)],
    ["unknown tag", (s: any) => (s.tags = ["filtres"])],
    ["no tags", (s: any) => (s.tags = [])],
    ["unknown verifier", (s: any) => (s.verifier = "lean")],
    ["subckt name starting with a digit", (s: any) => (s.interface.subckt = "1DUT")],
    ["duplicate port names", (s: any) => (s.interface.ports = ["in", "IN", "gnd"])],
    ["no allowed parts", (s: any) => (s.parts.allowed = {})],
    ["unknown part kind", (s: any) => (s.parts.allowed.Z = {})],
    ["series on a modelled part", (s: any) => (s.parts.allowed.Q = { series: "E24", models: ["NPN"] })],
    ["modelled part without models", (s: any) => (s.parts.allowed.Q = { models: [] })],
    ["passive min above max", (s: any) => (s.parts.allowed.R = { min: 10, max: 1 })],
    ["unknown E-series", (s: any) => (s.parts.allowed.R = { series: "E25" })],
    ["no analyses", (s: any) => (s.analyses = [])],
    ["duplicate analysis types", (s: any) => s.analyses.push({ ...s.analyses[0] })],
    ["ac fstop below fstart", (s: any) => (s.analyses[0] = { type: "ac", sweep: "dec", points: 10, fstart: 1e3, fstop: 1 })],
    ["tran start after stop", (s: any) => (s.analyses[0] = { type: "tran", step: 1e-6, stop: 1e-3, start: 2e-3 })],
    ["huge tran", (s: any) => (s.analyses[0] = { type: "tran", step: 1e-12, stop: 1 })],
    ["measurement from an op analysis", (s: any) => (s.measurements.f3db.analysis = "op")],
    ["uppercase metric name", (s: any) => (s.measurements = { F3DB: { analysis: "ac", unit: "Hz" } })],
    ["constraint with no bounds", (s: any) => (s.constraints[0] = { id: "cutoff", metric: "f3db" })],
    ["constraint min above max", (s: any) => (s.constraints[0] = { id: "cutoff", metric: "f3db", min: 2, max: 1 })],
    ["duplicate constraint ids", (s: any) => s.constraints.push({ ...s.constraints[0] })],
    ["no constraints", (s: any) => (s.constraints = [])],
    ["duplicate score metrics", (s: any) => (s.score = [{ metric: "f3db", direction: "min" }, { metric: "f3db", direction: "max" }])],
    ["bad score direction", (s: any) => (s.score = [{ metric: "f3db", direction: "lowest" }])],
    ["tolerance spread above 50%", (s: any) => (s.tolerance = { runs: 100, seed: 1, distribution: "uniform", spread: { R: 0.6 }, yield_min: 0.9 })],
    ["tolerance with empty spread", (s: any) => (s.tolerance = { runs: 100, seed: 1, distribution: "uniform", spread: {}, yield_min: 0.9 })],
    ["plot trace with a shell-ish expression", (s: any) => (s.plots = [{ id: "p", analysis: "ac", title: "P", traces: [{ expr: "v(out); shell rm", label: "x", unit: "" }] }])],
    ["wall time over 60 s", (s: any) => (s.limits = { wall_seconds: 120 })],
  ])("rejects %s", (_name, patch) => {
    expect(parse(patch).success).toBe(false);
  });

  it("accepts a full spec with every optional block", () => {
    const r = parse((s) => {
      s.authors = ["octocat"];
      s.source = { name: "Textbook exercise 4.2", url: "https://example.com/book" };
      s.prize = "Bragging rights.";
      s.library = ["opamp-generic"];
      s.parts.allowed.X = { subckts: ["OPAMP_GENERIC"], max_count: 2 };
      s.parts.allowed.V = { max_count: 1, min: 0, max: 5 };
      s.parts.max_total = 12;
      s.analyses.push({ type: "tran", step: 1e-6, stop: 1e-3, uic: true }, { type: "dc", source: "VIN", start: 0, stop: 5, step: 0.1 }, { type: "op" });
      s.score = [{ metric: "part_count", direction: "min" }, { metric: "f3db", direction: "max" }];
      s.tolerance = { runs: 200, seed: 7, distribution: "gaussian", spread: { R: 0.05, C: 0.1 }, yield_min: 0.95 };
      s.plots = [{ id: "bode", analysis: "ac", title: "Bode", x_scale: "log", traces: [{ expr: "vdb(out)", label: "Gain", unit: "dB" }, { expr: "vp(out)", label: "Phase", unit: "deg", axis: "right" }] }];
      s.limits = { wall_seconds: 10 };
    });
    expect(r.success, messages(r)).toBe(true);
  });
});

describe("availableMetrics", () => {
  it("includes static metrics and measurements, and yield only with tolerance", () => {
    const spec = SpecSchema.parse(minimalSpec());
    const names = availableMetrics(spec);
    expect(names.has("part_count")).toBe(true);
    expect(names.has("count_r")).toBe(true);
    expect(names.has("f3db")).toBe(true);
    expect(names.has("yield")).toBe(false);
    const withTol = { ...spec, tolerance: { runs: 10, seed: 1, distribution: "uniform" as const, spread: { R: 0.05 }, yield_min: 0.9 } };
    expect(availableMetrics(withTol).has("yield")).toBe(true);
  });
});
