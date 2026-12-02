import { describe, expect, it } from "vitest";
import { LOCAL_DESIGN_FILE, composeDeck, composeLocalTestbench, dutInstances, measuredNames } from "../src/grading/deck";
import { compareScores, evaluate } from "../src/grading/evaluate";
import { monteCarloRuns, mulberry32 } from "../src/grading/montecarlo";
import { decimate, parseNgspiceOutput, parseWrdata } from "../src/grading/output";
import { sanitizeSubmission } from "../src/netlist/sanitize";
import { loadProblem } from "../src/problems/load";
import { SpecSchema, type Spec } from "../src/spec/schema";
import { PROBLEMS_DIR } from "./helpers";

// Real ngspice 47 output for the RC problem (nominal run, then an altered re-run).
const NGSPICE_OUT = `Note: No compatibility mode selected!


Circuit: * rc-lowpass-1khz v1

@@grader run 0
Doing analysis at TEMP = 27.000000 and TNOM = 27.000000

Using SPARSE 1.3 as Direct Linear Solver

No. of Data Rows : 601

  Measurements for AC Analysis

gain_dc             =  -1.33998e-01
f3db                =   1.00810e+03
atten_10k           =  -1.98181e+01

@@grader run 1
Doing analysis at TEMP = 27.000000 and TNOM = 27.000000

  Measurements for AC Analysis

gain_dc             =  -2.62462e-01
f3db                =   failed
atten_10k           =  -2.56630e+01

Error: measure  f3db  when(WHEN) : out of interval
 .meas ac f3db when vdb(out)=-3 fall=1 failed!
@@grader done
ngspice-47 done
`;

function rcSpec(patch: (s: Record<string, any>) => void = () => {}): Spec {
  const s: Record<string, any> = {
    slug: "rc-test",
    title: "RC test",
    summary: "A spec for grading tests only.",
    version: 1,
    published: "2026-12-02",
    verifier: "ngspice",
    origin: "starter",
    difficulty: 1,
    tags: ["filters"],
    interface: { subckt: "DUT", ports: ["in", "out", "gnd"] },
    parts: { allowed: { R: { series: "E24" }, C: { series: "E12" } } },
    analyses: [{ type: "ac", sweep: "dec", points: 100, fstart: 1, fstop: 1e6 }],
    measurements: {
      gain_dc: { analysis: "ac", unit: "dB" },
      f3db: { analysis: "ac", unit: "Hz", label: "−3 dB frequency" },
      atten_10k: { analysis: "ac", unit: "dB" },
      f3db_err: { expr: "abs(f3db - 1000)", unit: "Hz" },
    },
    constraints: [
      { id: "cutoff", metric: "f3db", min: 950, max: 1050 },
      { id: "rolloff", metric: "atten_10k", max: -19 },
    ],
    score: [
      { metric: "part_count", direction: "min" },
      { metric: "f3db_err", direction: "min" },
    ],
    plots: [{ id: "bode", analysis: "ac", title: "Bode", traces: [{ expr: "vdb(out)", label: "Gain", unit: "dB" }] }],
  };
  patch(s);
  return SpecSchema.parse(s);
}

const metrics = { part_count: 2, count_r: 1, count_c: 1 } as any;

describe("parseNgspiceOutput", () => {
  it("reads declared .meas values per run and marks failures as null", () => {
    const out = parseNgspiceOutput(NGSPICE_OUT, ["gain_dc", "f3db", "atten_10k"], 2);
    expect(out.completed).toBe(true);
    expect(out.runs[0]).toEqual({ gain_dc: -0.133998, f3db: 1008.1, atten_10k: -19.8181 });
    expect(out.runs[1]).toEqual({ gain_dc: -0.262462, f3db: null, atten_10k: -25.663 });
    expect(out.diagnostics.some((d) => d.includes("out of interval"))).toBe(true);
  });

  it("ignores name = value lines that are not declared or not in a measurement block", () => {
    const spoof = "@@grader run 0\nf3db = 1000\n  Measurements for AC Analysis\nsecret = 1\nf3db = 999\n@@grader done\n";
    const out = parseNgspiceOutput(spoof, ["f3db"], 1);
    expect(out.runs[0]).toEqual({ f3db: 999 });
  });

  it("flags output that stops before the end marker", () => {
    const out = parseNgspiceOutput("@@grader run 0\n  Measurements for AC Analysis\nf3db = 1e3\n", ["f3db"], 3);
    expect(out.completed).toBe(false);
    expect(out.runs).toHaveLength(3);
    expect(out.runs[2]).toEqual({ f3db: null });
  });
});

describe("parseWrdata and decimate", () => {
  const text = " frequency       vdb(out)        vp(out)        \n 1.00000000e+00 -1.33602550e-01 -5.49537793e-02 \n 1.25892541e+00 -1.33604887e-01 -6.91826968e-02 \n";

  it("reads the scale and one column per expression", () => {
    expect(parseWrdata(text, ["vdb(out)", "vp(out)"])).toEqual({
      x: [1, 1.25892541],
      columns: { "vdb(out)": [-0.13360255, -0.133604887], "vp(out)": [-0.0549537793, -0.0691826968] },
    });
  });

  it("returns null when the column count is off (e.g. a complex vector)", () => {
    expect(parseWrdata(text, ["v(out)"])).toBeNull();
  });

  it("keeps the first and last points when decimating", () => {
    const x = Array.from({ length: 10_001 }, (_, i) => i);
    const d = decimate({ x, columns: { y: x.map((v) => v * 2) } }, 100);
    expect(d.x).toHaveLength(100);
    expect(d.x[0]).toBe(0);
    expect(d.x[99]).toBe(10_000);
    expect(d.columns.y![99]).toBe(20_000);
  });
});

describe("evaluate", () => {
  const run0 = { gain_dc: -0.133998, f3db: 1008.1, atten_10k: -19.8181 };

  it("passes, computes derived values and builds the score", () => {
    const e = evaluate(rcSpec(), metrics, [run0]);
    expect(e.passed).toBe(true);
    expect(e.measurements.f3db_err).toBe(8.1);
    expect(e.constraints.map((c) => [c.id, c.pass])).toEqual([["cutoff", true], ["rolloff", true]]);
    expect(e.score).toEqual([
      { metric: "part_count", label: "part count", unit: "", direction: "min", value: 2 },
      { metric: "f3db_err", label: "f3db err", unit: "Hz", direction: "min", value: 8.1 },
    ]);
  });

  it("fails a constraint that is out of range and gives no score", () => {
    const e = evaluate(rcSpec(), metrics, [{ ...run0, f3db: 1100 }]);
    expect(e.passed).toBe(false);
    expect(e.score).toBeNull();
    expect(e.reason).toBe("−3 dB frequency: out of range");
  });

  it("fails when a measurement failed, and derived values depending on it are null", () => {
    const e = evaluate(rcSpec(), metrics, [{ ...run0, f3db: null }]);
    expect(e.passed).toBe(false);
    expect(e.measurements.f3db_err).toBeNull();
    expect(e.constraints[0]).toMatchObject({ pass: false, note: "measurement failed" });
  });

  it("can constrain static metrics", () => {
    const spec = rcSpec((s) => s.constraints.push({ id: "small", metric: "part_count", max: 1 }));
    expect(evaluate(spec, metrics, [run0]).passed).toBe(false);
  });

  it("computes Monte Carlo yield and adds it as a constraint", () => {
    // The evaluator counts the samples it is given (the grader always supplies tolerance.runs of them).
    const spec = rcSpec((s) => (s.tolerance = { runs: 10, seed: 1, distribution: "uniform", spread: { R: 0.05 }, yield_min: 0.75 }));
    const runs = [run0, run0, { ...run0, f3db: 1060 }, run0, { ...run0, f3db: null }];
    const e = evaluate(spec, metrics, runs);
    expect(e.tolerance).toMatchObject({ runs: 4, passing: 2, yield: 0.5, required: 0.75 });
    expect(e.tolerance!.ranges.f3db).toEqual({ min: 1008.1, max: 1060, failed: 1 });
    expect(e.constraints.at(-1)).toMatchObject({ id: "tolerance_yield", value: 0.5, pass: false });
    expect(e.passed).toBe(false);
  });

  it("orders scores objective by objective", () => {
    const s = (a: number, b: number) => [
      { direction: "min" as const, value: a },
      { direction: "min" as const, value: b },
    ];
    expect(compareScores(s(2, 8), s(3, 1))).toBe(-1);
    expect(compareScores(s(2, 8), s(2, 1))).toBe(1);
    expect(compareScores(s(2, 1), s(2, 1))).toBe(0);
    expect(compareScores([{ direction: "max", value: 5 }], [{ direction: "max", value: 4 }])).toBe(-1);
  });
});

describe("Monte Carlo sampling", () => {
  const dutOf = (text: string) => {
    const r = sanitizeSubmission(text, { spec: rcSpec(), libSubckts: new Map() });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    return r.dut;
  };
  const dut = dutOf(".subckt DUT in out gnd\nR1 in out 1.5k\nC1 out gnd 100n\n.ends\n");

  it("is deterministic for a seed and stays within the spread", () => {
    const tol = { runs: 500, seed: 42, distribution: "uniform" as const, spread: { R: 0.05 }, yield_min: 0.9 };
    const a = monteCarloRuns(dut, tol);
    const b = monteCarloRuns(dut, tol);
    expect(a).toEqual(b);
    expect(a).toHaveLength(500);
    const r = a.map((p) => p.get("r1")!);
    expect(Math.min(...r)).toBeGreaterThanOrEqual(1500 * 0.95);
    expect(Math.max(...r)).toBeLessThanOrEqual(1500 * 1.05);
    expect(a[0]!.has("c1")).toBe(false);
    expect(monteCarloRuns(dut, { ...tol, seed: 43 })[0]!.get("r1")).not.toBe(r[0]);
  });

  it("truncates the gaussian at ±spread and centres it on nominal", () => {
    const runs = monteCarloRuns(dut, { runs: 2000, seed: 7, distribution: "gaussian", spread: { R: 0.05, C: 0.1 }, yield_min: 0.9 });
    const r = runs.map((p) => p.get("r1")! / 1500 - 1);
    expect(Math.max(...r.map(Math.abs))).toBeLessThanOrEqual(0.05 + 1e-12);
    const mean = r.reduce((a, b) => a + b, 0) / r.length;
    expect(Math.abs(mean)).toBeLessThan(0.002);
  });

  it("matches the reference mulberry32 sequence (changing it would change every yield)", () => {
    const rand = mulberry32(1);
    expect([rand(), rand(), rand()].map((v) => v.toFixed(8))).toEqual(["0.62707394", "0.00273572", "0.52744704"]);
  });
});

describe("composeDeck", () => {
  const problem = loadProblem(PROBLEMS_DIR, "rc-lowpass-1khz");
  const sanitized = sanitizeSubmission(problem.reference!, { spec: problem.spec, libSubckts: problem.libSubckts });
  if (!sanitized.ok) throw new Error("reference should sanitize");

  it("finds the harness's DUT instances", () => {
    expect(dutInstances(problem.harness, "DUT")).toEqual(["x1"]);
    expect(dutInstances("X1 a b DUT\nXload b 0 LOAD\nxB c d dut\n", "DUT")).toEqual(["x1", "xb"]);
  });

  it("puts analyses and the control block after the harness, and only the canonical DUT", () => {
    const deck = composeDeck({ spec: problem.spec, slug: problem.slug, harness: problem.harness, libraries: [], dut: sanitized.dut, perturbations: [] });
    expect(deck).toContain(".subckt DUT p_in p_out p_gnd\nR1 p_in p_out 1500\nC1 p_out p_gnd 1e-7\n.ends DUT");
    expect(deck).toContain(".ac dec 100 1 1000000");
    expect(deck).toContain("@@grader run 0\nrun\nsetplot ac1\nwrdata plot_bode.txt vdb(out) vp(out)");
    expect(deck.indexOf(".control")).toBeGreaterThan(deck.indexOf("X1 in out 0 DUT"));
    expect(deck.trimEnd().endsWith(".end")).toBe(true);
    expect(deck).not.toContain("Baseline"); // the reference's comment text never reaches the deck
  });

  it("re-runs with altered values for each Monte Carlo sample", () => {
    const perturbations = [new Map([["r1", 1490.5]]), new Map([["r1", 1512.25]])];
    const deck = composeDeck({ spec: problem.spec, slug: problem.slug, harness: problem.harness, libraries: [], dut: sanitized.dut, perturbations });
    expect(deck).toContain("echo @@grader run 1\nalter r.x1.r1 = 1490.5\nrun\necho @@grader run 2\nalter r.x1.r1 = 1512.25\nrun\necho @@grader done");
  });

  it("formats every analysis type", () => {
    const spec = rcSpec((s) => {
      s.analyses = [
        { type: "op" },
        { type: "dc", source: "VIN", start: 0, stop: 5, step: 0.5 },
        { type: "tran", step: 1e-6, stop: 1e-3, max_step: 1e-7, uic: true },
      ];
      s.measurements = { v: { analysis: "dc", unit: "V" } };
      s.constraints = [{ id: "v", metric: "v", min: 0 }];
      s.score = [];
      s.plots = [];
    });
    const deck = composeDeck({ spec, slug: "x", harness: "X1 a b 0 DUT\n", libraries: [], dut: sanitized.dut, perturbations: [] });
    expect(deck).toContain(".op\n.dc VIN 0 5 0.5\n.tran 0.000001 0.001 0 1e-7 uic");
    expect(measuredNames(spec)).toEqual(["v"]);
  });
});

describe("composeLocalTestbench", () => {
  it("includes the design file, libraries, harness and analyses, and runs once", () => {
    const problem = loadProblem(PROBLEMS_DIR, "opamp-26db-bandwidth");
    const deck = composeLocalTestbench({ spec: problem.spec, slug: problem.slug, harness: problem.harness, libraries: problem.libraries });
    const lines = deck.split("\n");
    expect(lines[0]).toMatch(/^\* /); // SPICE treats line 1 as the title
    expect(lines).toContain(`.include ${LOCAL_DESIGN_FILE}`);
    expect(deck).toContain(".subckt OPAMP_GENERIC");
    expect(deck).toContain(problem.harness.trimEnd());
    expect(lines).toContain(".ac dec 50 10 100000000");
    expect(deck.match(/^run$/gm)).toHaveLength(1);
    expect(deck).toContain("set units=degrees");
    expect(deck).not.toMatch(/alter|wrdata|@@grader/);
    expect(deck.trimEnd().endsWith(".end")).toBe(true);
  });
});
