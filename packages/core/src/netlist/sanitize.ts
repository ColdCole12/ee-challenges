/**
 * Submission sanitizer. Every submission is treated as hostile.
 *
 * The netlist is parsed into elements; anything not on an allowlist is
 * rejected with a line number and a reason. The grader then writes a fresh
 * netlist from the parsed elements (emitDut) and never passes the
 * submitted text to ngspice. So directives such as `.control`, `.include`,
 * `*ng_script`, `shell` or `codemodel` can't reach the simulator even if a
 * check here were missed: the emitter only prints names and numbers it
 * validated itself.
 *
 * Accepted shape: optional comments, exactly one `.subckt <DUT> <ports>`
 * block, optional trailing `.end`. Inside the block: element lines of the
 * kinds the spec allows. No other dot-commands, no nested subcircuits, no
 * expressions, no models defined by the submitter.
 */

import type { PartKind, Spec } from "../spec/schema";
import { PART_KINDS } from "../spec/schema";
import { STATIC_METRICS } from "../spec/metrics";
import { spiceLines, type SpiceLine } from "../spice/lines";
import { inSeries, nearestInSeries } from "./eseries";
import { formatEngineering, formatSpiceNumber, parseSpiceNumber } from "./values";

export const SUBMISSION_LIMITS = {
  maxBytes: 64 * 1024,
  maxLines: 2000,
  maxElements: 500,
  maxErrors: 25,
} as const;

const ELEMENT_NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const NODE_RE = /^[A-Za-z0-9_]{1,32}$/;
const GLOBAL_GROUND = new Set(["0", "gnd"]);

export interface Rejection {
  line?: number;
  message: string;
}

export interface DutElement {
  kind: PartKind;
  /** Element name as submitted (validated), e.g. R1. */
  name: string;
  /** Canonical node names: p_<port> for ports, n<k> for internal nodes. */
  nodes: string[];
  /** Primary value for R, C, L (ohm/farad/henry), V, I (DC volts/amps), E, G (gain). */
  value?: number;
  /** Model or subcircuit name, as spelled in the spec. */
  model?: string;
  /** MOSFET geometry. */
  params?: { w?: number; l?: number };
  /** Source line number in the submission. */
  line: number;
}

export interface CanonicalDut {
  subckt: string;
  /** Canonical port node names, in the spec's order. */
  ports: string[];
  elements: DutElement[];
  /** Submitted node name (lowercase) → canonical name, for showing users what happened. */
  nodeMap: Record<string, string>;
}

export type StaticMetrics = Record<(typeof STATIC_METRICS)[number], number>;

export type SanitizeResult =
  | { ok: true; dut: CanonicalDut; metrics: StaticMetrics }
  | { ok: false; errors: Rejection[] };

export interface SanitizeContext {
  spec: Pick<Spec, "interface" | "parts">;
  /** Subcircuits provided by the problem's libraries: lowercase name → port count. */
  libSubckts: ReadonlyMap<string, number>;
}

class Rejected {
  errors: Rejection[] = [];
  add(message: string, line?: number) {
    if (this.errors.length < SUBMISSION_LIMITS.maxErrors) this.errors.push({ line, message });
  }
}

export function sanitizeSubmission(text: string, ctx: SanitizeContext): SanitizeResult {
  const r = new Rejected();

  // ── Envelope ──────────────────────────────────────────────────────────────
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > SUBMISSION_LIMITS.maxBytes) return fail(`netlist is ${bytes} bytes; the limit is ${SUBMISSION_LIMITS.maxBytes}`);
  const physical = text.replace(/\r\n?/g, "\n").split("\n");
  if (physical.length > SUBMISSION_LIMITS.maxLines) return fail(`netlist has ${physical.length} lines; the limit is ${SUBMISSION_LIMITS.maxLines}`);
  physical.forEach((l, i) => {
    const bad = /[^\t\x20-\x7e]/.exec(l);
    if (bad) r.add(`character ${JSON.stringify(bad[0])} (U+${bad[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}) is not allowed; use plain ASCII`, i + 1);
  });
  if (r.errors.length) return { ok: false, errors: r.errors };

  // ── Structure ─────────────────────────────────────────────────────────────
  const lines = spiceLines(text).map((l) => ({ ...l, text: normalizeEquals(l.text) }));
  const want = ctx.spec.interface;
  const dutName = want.subckt.toLowerCase();
  let inside = false;
  let seenDut = false;
  let closed = false;
  let header: SpiceLine | undefined;
  const body: SpiceLine[] = [];

  lines.forEach((line, idx) => {
    const t = line.text.split(/\s+/);
    const head = t[0]!.toLowerCase();
    if (head.startsWith("+")) return r.add("continuation line (+) has nothing to continue", line.line);
    if (!inside) {
      if (head === ".subckt") {
        if (seenDut) return r.add(`only one .subckt block is allowed`, line.line);
        if (t[1]?.toLowerCase() !== dutName) {
          return r.add(`only .subckt ${want.subckt} is allowed here (found .subckt ${t[1] ?? ""}); helper subcircuits are not supported`, line.line);
        }
        inside = true;
        seenDut = true;
        header = line;
        return;
      }
      if (head === ".end" && idx === lines.length - 1) return;
      if (head.startsWith(".")) return r.add(`${head} is not allowed; a submission may only contain the .subckt ${want.subckt} block`, line.line);
      return r.add(`"${clip(line.text)}" is outside .subckt ${want.subckt}; only comments (starting with *) may appear outside the block`, line.line);
    }
    if (head === ".ends") {
      if (t[1] && t[1].toLowerCase() !== dutName) return r.add(`.ends ${t[1]} doesn't match .subckt ${want.subckt}`, line.line);
      inside = false;
      closed = true;
      return;
    }
    if (head === ".subckt") return r.add("nested .subckt definitions are not allowed", line.line);
    if (head.startsWith(".")) return r.add(`${head} is not allowed inside the subcircuit; only element lines are`, line.line);
    body.push(line);
  });

  if (!seenDut) r.add(`no .subckt ${want.subckt} block found`);
  else if (!closed) r.add(`.subckt ${want.subckt} is never closed with .ends`, header?.line);
  if (r.errors.length) return { ok: false, errors: r.errors };

  // ── Ports ─────────────────────────────────────────────────────────────────
  const portTokens = header!.text.split(/\s+/).slice(2);
  if (portTokens.some((p) => p.includes("=") || p.toLowerCase() === "params:")) {
    r.add("subcircuit parameters are not supported", header!.line);
  }
  if (portTokens.length !== want.ports.length) {
    r.add(`.subckt ${want.subckt} needs ${want.ports.length} ports (${want.ports.join(" ")}), found ${portTokens.length}`, header!.line);
  }
  const nodeMap = new Map<string, string>();
  portTokens.forEach((p, i) => {
    const key = p.toLowerCase();
    if (!NODE_RE.test(p)) return r.add(`port name "${clip(p)}" must be letters, digits or _`, header!.line);
    if (key === "0") return r.add(`port ${i + 1} can't be named 0: that is global ground`, header!.line);
    if (nodeMap.has(key)) return r.add(`port "${p}" is listed twice`, header!.line);
    const specPort = want.ports[i];
    if (specPort) nodeMap.set(key, `p_${specPort.toLowerCase()}`);
  });
  if (r.errors.length) return { ok: false, errors: r.errors };

  // ── Elements ──────────────────────────────────────────────────────────────
  const allowed = ctx.spec.parts.allowed;
  const elements: DutElement[] = [];
  const names = new Set<string>();
  let internal = 0;

  const node = (tok: string, line: number): string | null => {
    const key = tok.toLowerCase();
    if (!NODE_RE.test(tok)) {
      r.add(`node name "${clip(tok)}" must be letters, digits or _ (at most 32)`, line);
      return null;
    }
    const known = nodeMap.get(key);
    if (known) return known;
    if (GLOBAL_GROUND.has(key)) {
      r.add(`node "${tok}" is global ground in ngspice; connect to one of the ports (${want.ports.join(", ")}) instead`, line);
      return null;
    }
    const fresh = `n${++internal}`;
    nodeMap.set(key, fresh);
    return fresh;
  };

  for (const line of body) {
    if (elements.length >= SUBMISSION_LIMITS.maxElements) {
      r.add(`more than ${SUBMISSION_LIMITS.maxElements} elements`, line.line);
      break;
    }
    const t = line.text.split(/\s+/);
    const name = t[0]!;
    const kind = name[0]!.toUpperCase() as PartKind;
    if (!ELEMENT_NAME_RE.test(name)) {
      r.add(`element name "${clip(name)}" must start with a letter and use letters, digits or _ (at most 32)`, line.line);
      continue;
    }
    if (!(PART_KINDS as readonly string[]).includes(kind)) {
      r.add(`${name}: element type ${kind} is not supported`, line.line);
      continue;
    }
    if (!allowed[kind]) {
      r.add(`${name}: ${describeKind(kind)} elements are not allowed in this problem (allowed: ${Object.keys(allowed).join(", ")})`, line.line);
      continue;
    }
    const key = name.toLowerCase();
    if (names.has(key)) {
      r.add(`${name}: element name used twice`, line.line);
      continue;
    }
    names.add(key);
    const el = parseElement(kind, t, line.line, ctx, node, r);
    if (el) elements.push(el);
  }

  if (elements.length === 0 && r.errors.length === 0) r.add(`.subckt ${want.subckt} has no elements`, header!.line);

  // ── Counts ────────────────────────────────────────────────────────────────
  const counts = new Map<PartKind, number>();
  for (const e of elements) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  for (const [kind, n] of counts) {
    const max = allowed[kind]?.max_count;
    if (max !== undefined && n > max) r.add(`${n} ${describeKind(kind)} elements; at most ${max} allowed`);
  }
  const maxTotal = ctx.spec.parts.max_total;
  if (maxTotal !== undefined && elements.length > maxTotal) r.add(`${elements.length} elements in total; at most ${maxTotal} allowed`);

  if (r.errors.length) return { ok: false, errors: r.errors };

  const metrics = Object.fromEntries(STATIC_METRICS.map((m) => [m, 0])) as StaticMetrics;
  metrics.part_count = elements.length;
  for (const [kind, n] of counts) metrics[`count_${kind.toLowerCase()}` as keyof StaticMetrics] = n;

  return {
    ok: true,
    dut: {
      subckt: want.subckt,
      ports: want.ports.map((p) => `p_${p.toLowerCase()}`),
      elements,
      nodeMap: Object.fromEntries(nodeMap),
    },
    metrics,
  };

  function fail(message: string): SanitizeResult {
    return { ok: false, errors: [{ message }] };
  }
}

// ── Per-kind element grammar ────────────────────────────────────────────────

type NodeFn = (tok: string, line: number) => string | null;

function parseElement(kind: PartKind, t: string[], line: number, ctx: SanitizeContext, node: NodeFn, r: Rejected): DutElement | null {
  const name = t[0]!;
  const allowed = ctx.spec.parts.allowed;
  const nodes = (toks: string[]) => {
    const out = toks.map((x) => node(x, line));
    return out.every((x): x is string => x !== null) ? out : null;
  };
  const shape = (expected: string) => r.add(`${name}: expected "${expected}", got "${clip(t.join(" "))}"`, line);

  switch (kind) {
    case "R":
    case "C":
    case "L": {
      if (t.length !== 4) return shape(`${kind}name node1 node2 value`), null;
      const n = nodes(t.slice(1, 3));
      const value = number(t[3]!, name, line, r);
      if (!n || value === null) return null;
      if (!(value > 0)) return r.add(`${name}: value must be positive`, line), null;
      const rule = allowed[kind]!;
      const unit = { R: "Ω", C: "F", L: "H" }[kind];
      if (rule.min !== undefined && value < rule.min) r.add(`${name}: ${formatEngineering(value)}${unit} is below the minimum ${formatEngineering(rule.min)}${unit}`, line);
      if (rule.max !== undefined && value > rule.max) r.add(`${name}: ${formatEngineering(value)}${unit} is above the maximum ${formatEngineering(rule.max)}${unit}`, line);
      if (rule.series && !inSeries(value, rule.series)) {
        const [lo, hi] = nearestInSeries(value, rule.series);
        r.add(`${name}: ${formatEngineering(value)}${unit} is not an ${rule.series} value (nearest: ${formatEngineering(lo)}${unit} or ${formatEngineering(hi)}${unit})`, line);
      }
      return { kind, name, nodes: n, value, line };
    }
    case "V":
    case "I": {
      const rest = t.slice(3);
      if (rest[0]?.toLowerCase() === "dc") rest.shift();
      if (t.length < 4 || rest.length !== 1) return shape(`${kind}name n+ n- [DC] value (DC bias only)`), null;
      const n = nodes(t.slice(1, 3));
      const value = number(rest[0]!, name, line, r);
      if (!n || value === null) return null;
      const rule = allowed[kind]!;
      if (rule.min !== undefined && value < rule.min) r.add(`${name}: ${value} is below the minimum ${rule.min}`, line);
      if (rule.max !== undefined && value > rule.max) r.add(`${name}: ${value} is above the maximum ${rule.max}`, line);
      return { kind, name, nodes: n, value, line };
    }
    case "E":
    case "G": {
      if (t.length !== 6) return shape(`${kind}name n+ n- nc+ nc- gain`), null;
      const n = nodes(t.slice(1, 5));
      const value = number(t[5]!, name, line, r);
      if (!n || value === null) return null;
      return { kind, name, nodes: n, value, line };
    }
    case "D":
    case "J":
    case "Q":
    case "S":
    case "M": {
      const counts: Record<typeof kind, number[]> = { D: [2], J: [3], Q: [3, 4], S: [4], M: [4] };
      const tail = kind === "M" ? t.slice(1).filter((x) => !x.includes("=")) : t.slice(1);
      const nodeCount = tail.length - 1;
      if (!counts[kind].includes(nodeCount)) {
        const form = { D: "Dname anode cathode model", J: "Jname d g s model", Q: "Qname c b e [substrate] model", S: "Sname n+ n- nc+ nc- model", M: "Mname d g s b model [W=..] [L=..]" }[kind];
        return shape(form), null;
      }
      const n = nodes(tail.slice(0, nodeCount));
      const model = allowedName(tail[nodeCount]!, allowed[kind]!.models, name, "model", line, r);
      if (!n || !model) return null;
      const el: DutElement = { kind, name, nodes: n, model, line };
      if (kind === "M") {
        const params: { w?: number; l?: number } = {};
        for (const p of t.slice(1).filter((x) => x.includes("="))) {
          const [k, v] = p.split("=");
          const key = k!.toLowerCase();
          if (key !== "w" && key !== "l") {
            r.add(`${name}: only W= and L= are allowed on a MOSFET (found ${clip(p)})`, line);
            continue;
          }
          const val = number(v ?? "", name, line, r);
          if (val === null) continue;
          if (val < 1e-7 || val > 1e-2) r.add(`${name}: ${key.toUpperCase()}=${formatEngineering(val)}m is outside 100 nm to 10 mm`, line);
          params[key] = val;
        }
        el.params = params;
      }
      return el;
    }
    case "X": {
      if (t.length < 3) return shape("Xname node1 node2 ... subckt"), null;
      if (t.some((x) => x.includes("=") || x.toLowerCase() === "params:")) return r.add(`${name}: subcircuit parameters are not supported`, line), null;
      const sub = allowedName(t[t.length - 1]!, allowed.X!.subckts, name, "subcircuit", line, r);
      if (!sub) return null;
      const portCount = ctx.libSubckts.get(sub.toLowerCase());
      const given = t.length - 2;
      if (portCount === undefined) return r.add(`${name}: subcircuit ${sub} is not available`, line), null;
      if (given !== portCount) return r.add(`${name}: ${sub} has ${portCount} pins, ${given} given`, line), null;
      const n = nodes(t.slice(1, -1));
      return n ? { kind, name, nodes: n, model: sub, line } : null;
    }
  }
  return null;
}

function number(tok: string, name: string, line: number, r: Rejected): number | null {
  const v = parseSpiceNumber(tok);
  if (v === null) r.add(`${name}: "${clip(tok)}" is not a number (expressions and parameters are not allowed)`, line);
  return v;
}

function allowedName(tok: string, list: string[], name: string, what: string, line: number, r: Rejected): string | null {
  const hit = list.find((m) => m.toLowerCase() === tok.toLowerCase());
  if (!hit) r.add(`${name}: ${what} "${clip(tok)}" is not allowed here (allowed: ${list.join(", ")})`, line);
  return hit ?? null;
}

function describeKind(kind: PartKind): string {
  const names: Record<PartKind, string> = {
    R: "resistor (R)",
    C: "capacitor (C)",
    L: "inductor (L)",
    D: "diode (D)",
    Q: "BJT (Q)",
    J: "JFET (J)",
    M: "MOSFET (M)",
    S: "switch (S)",
    X: "subcircuit (X)",
    V: "voltage source (V)",
    I: "current source (I)",
    E: "VCVS (E)",
    G: "VCCS (G)",
  };
  return names[kind];
}

/** `W = 1u` → `W=1u`, so params tokenize as one word. */
function normalizeEquals(s: string): string {
  return s.replace(/\s*=\s*/g, "=");
}

function clip(s: string, n = 60): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

// ── Emitter ─────────────────────────────────────────────────────────────────

/** Writes the canonical DUT. Only validated names and formatted numbers appear in the output. */
export function emitDut(dut: CanonicalDut, overrides?: ReadonlyMap<string, number>): string {
  const lines = [`.subckt ${dut.subckt} ${dut.ports.join(" ")}`];
  for (const e of dut.elements) {
    const v = overrides?.get(e.name.toLowerCase()) ?? e.value;
    switch (e.kind) {
      case "R":
      case "C":
      case "L":
      case "V":
      case "I":
      case "E":
      case "G":
        lines.push(`${e.name} ${e.nodes.join(" ")} ${formatSpiceNumber(v!)}`);
        break;
      case "M": {
        const geo = [e.params?.w !== undefined ? `W=${formatSpiceNumber(e.params.w)}` : "", e.params?.l !== undefined ? `L=${formatSpiceNumber(e.params.l)}` : ""];
        lines.push([e.name, ...e.nodes, e.model!, ...geo].filter(Boolean).join(" "));
        break;
      }
      default:
        lines.push(`${e.name} ${e.nodes.join(" ")} ${e.model!}`);
    }
  }
  lines.push(`.ends ${dut.subckt}`);
  return `${lines.join("\n")}\n`;
}
