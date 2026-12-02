import type { Analysis, Spec } from "../spec/schema";
import { isDerived } from "../spec/schema";
import { emitDut, type CanonicalDut } from "../netlist/sanitize";
import { formatSpiceNumber } from "../netlist/values";
import { firstToken, spiceLines, tokens } from "../spice/lines";
import type { Perturbation } from "./montecarlo";

/** Lines the grader echoes so it can split ngspice's output by run. */
export const MARK = {
  run: (i: number) => `@@grader run ${i}`,
  done: "@@grader done",
} as const;

export const PLOT_FILE = (id: string) => `plot_${id}.txt`;

/** Names of the harness's X instances of the DUT subcircuit, lowercase (e.g. ["x1"]). */
export function dutInstances(harness: string, subckt: string): string[] {
  const want = subckt.toLowerCase();
  return spiceLines(harness)
    .filter((l) => firstToken(l).startsWith("x"))
    .filter((l) => {
      const t = tokens(l).slice(1);
      const params = t.findIndex((x) => x.includes("=") || x.toLowerCase() === "params:");
      const head = params >= 0 ? t.slice(0, params) : t;
      return head[head.length - 1]?.toLowerCase() === want;
    })
    .map((l) => firstToken(l));
}

export interface DeckInput {
  spec: Spec;
  slug: string;
  harness: string;
  libraries: { name: string; text: string }[];
  dut: CanonicalDut;
  /** Monte Carlo runs after the nominal run (may be empty). */
  perturbations: Perturbation[];
}

/**
 * Composes the full ngspice deck. Everything here is trusted (problem files)
 * or generated from validated data (the canonical DUT, numbers). The control
 * block runs the nominal analysis, writes plot data, then re-runs with
 * `alter`ed values for each Monte Carlo sample.
 */
export function composeDeck(input: DeckInput): string {
  const { spec, harness, libraries, dut, perturbations } = input;
  const instances = dutInstances(harness, spec.interface.subckt);
  const out: string[] = [];

  out.push(`* ${input.slug} v${spec.version} (deck composed by the grader)`);
  for (const lib of libraries) {
    out.push(`* ---- library: ${lib.name} ----`, lib.text.trimEnd());
  }
  out.push("* ---- device under test (canonical) ----", emitDut(dut).trimEnd());
  out.push("* ---- harness ----", harness.trimEnd());
  out.push("* ---- analyses ----", ...spec.analyses.map(analysisLine));

  out.push(".control", "set noaskquit", "set units=degrees", "set wr_singlescale", "set wr_vecnames");
  out.push(`echo ${MARK.run(0)}`, "run");
  for (const plot of spec.plots) {
    out.push(`setplot ${plot.analysis}1`, `wrdata ${PLOT_FILE(plot.id)} ${plot.traces.map((t) => t.expr).join(" ")}`);
  }
  perturbations.forEach((p, i) => {
    out.push(`echo ${MARK.run(i + 1)}`);
    for (const e of dut.elements) {
      const v = p.get(e.name.toLowerCase());
      if (v === undefined) continue;
      for (const inst of instances) out.push(`alter ${e.kind.toLowerCase()}.${inst}.${e.name.toLowerCase()} = ${formatSpiceNumber(v)}`);
    }
    out.push("run");
  });
  out.push(`echo ${MARK.done}`, "quit", ".endc", ".end", "");
  return out.join("\n");
}

/** File name the local test bench expects the solver's design in. */
export const LOCAL_DESIGN_FILE = "my-design.cir";

/**
 * A runnable deck for trying a design locally: the same libraries, harness
 * and analyses the grader uses (and the same `units=degrees`), with the design
 * pulled in by `.include`. It runs only the nominal simulation; derived
 * metrics, spec checks and Monte Carlo builds happen in the grader.
 */
export function composeLocalTestbench(input: Omit<DeckInput, "dut" | "perturbations">): string {
  const { spec, harness, libraries } = input;
  const out: string[] = [];
  out.push(
    `* ${spec.title}: local test bench for ${input.slug}, problem version ${spec.version}`,
    `* 1. Save your design (.subckt ${spec.interface.subckt} ${spec.interface.ports.join(" ")} ... .ends) as ${LOCAL_DESIGN_FILE} next to this file.`,
    "* 2. Run   ngspice -b testbench.cir   to print the measurements.",
    "*    To plot interactively, delete the quit line and run   ngspice testbench.cir",
    "* The grader simulates the same circuit, then computes derived metrics, checks",
    "* the spec and, for tolerance problems, simulates the Monte Carlo builds.",
    `.include ${LOCAL_DESIGN_FILE}`,
  );
  for (const lib of libraries) {
    out.push(`* ---- library: ${lib.name} ----`, lib.text.trimEnd());
  }
  out.push("* ---- harness ----", harness.trimEnd());
  out.push("* ---- analyses ----", ...spec.analyses.map(analysisLine));
  // `quit` matters in batch mode: without it ngspice re-evaluates the .meas
  // lines after the control block and prints them twice (or errors for AC).
  out.push(".control", "set units=degrees", "run", "quit", ".endc", ".end", "");
  return out.join("\n");
}

/** The SPICE dot-command for one analysis, exactly as the grader writes it. */
export function analysisLine(a: Analysis): string {
  const n = formatSpiceNumber;
  switch (a.type) {
    case "op":
      return ".op";
    case "dc":
      return `.dc ${a.source} ${n(a.start)} ${n(a.stop)} ${n(a.step)}`;
    case "ac":
      return `.ac ${a.sweep} ${a.points} ${n(a.fstart)} ${n(a.fstop)}`;
    case "tran": {
      const parts = [".tran", n(a.step), n(a.stop)];
      if (a.start !== undefined || a.max_step !== undefined) parts.push(n(a.start ?? 0));
      if (a.max_step !== undefined) parts.push(n(a.max_step));
      if (a.uic) parts.push("uic");
      return parts.join(" ");
    }
  }
}

/** Names of the .meas results ngspice will print (lowercase), i.e. non-derived measurements. */
export function measuredNames(spec: Spec): string[] {
  return Object.entries(spec.measurements)
    .filter(([, m]) => !isDerived(m))
    .map(([name]) => name.toLowerCase());
}
