import type { ReactNode } from "react";
import { analysisLine } from "@repo/core/grading";
import { formatQuantity } from "@repo/core/netlist";
import { YIELD_METRIC, isDerived, type PartKind, type Spec } from "@repo/core/spec";

/*
 * The machine-readable spec, rendered for people. Static tables use a native
 * <table> with BoardUI's .bui-table styling: they're read-only, so React
 * Aria's interactive grid would add JavaScript and nothing else.
 */

const PART_NAMES: Record<PartKind, string> = {
  R: "Resistors",
  C: "Capacitors",
  L: "Inductors",
  D: "Diodes",
  Q: "Bipolar transistors",
  J: "JFETs",
  M: "MOSFETs",
  S: "Voltage-controlled switches",
  X: "Subcircuits",
  V: "DC voltage sources",
  I: "DC current sources",
  E: "Ideal voltage amplifiers (VCVS)",
  G: "Ideal transconductors (VCCS)",
};

const PART_UNITS: Partial<Record<PartKind, string>> = { R: "Ω", C: "F", L: "H", V: "V", I: "A" };

const STATIC_LABELS: Record<string, string> = { part_count: "Parts in the design", [YIELD_METRIC]: "Monte Carlo yield" };

const q = (v: number, unit: string) => formatQuantity(v, unit, 6);

function partRule(kind: PartKind, rule: Record<string, unknown>): string {
  const unit = PART_UNITS[kind] ?? "";
  const min = typeof rule.min === "number" ? rule.min : undefined;
  const max = typeof rule.max === "number" ? rule.max : undefined;
  const range =
    min !== undefined && max !== undefined
      ? `${q(min, unit)} to ${q(max, unit)}`
      : min !== undefined
        ? `at least ${q(min, unit)}`
        : max !== undefined
          ? `up to ${q(max, unit)}`
          : null;
  if (Array.isArray(rule.models)) return `Models ${rule.models.join(", ")}`;
  if (Array.isArray(rule.subckts)) return rule.subckts.join(", ");
  if (typeof rule.series === "string") return `${rule.series} values${range ? `, ${range}` : ""}`;
  if (kind === "E" || kind === "G") return "Ideal, no limits";
  return range ? `Values ${range}` : "Any value";
}

function metricUnit(spec: Spec, metric: string): string {
  if (metric === YIELD_METRIC) return "";
  return spec.measurements[metric]?.unit ?? "";
}

function metricLabel(spec: Spec, metric: string): string {
  if (metric.startsWith("count_")) return `${PART_NAMES[metric.slice(6).toUpperCase() as PartKind] ?? metric} used`;
  return spec.measurements[metric]?.label ?? STATIC_LABELS[metric] ?? metric;
}

function rangeText(spec: Spec, metric: string, min?: number, max?: number): string {
  const fmt = (v: number) => (metric === YIELD_METRIC ? `${Number((v * 100).toPrecision(6))}%` : q(v, metricUnit(spec, metric)));
  if (min !== undefined && max !== undefined) return `${fmt(min)} to ${fmt(max)}`;
  if (min !== undefined) return `at least ${fmt(min)}`;
  return `at most ${fmt(max!)}`;
}

function describeAnalysis(a: Spec["analyses"][number]): string {
  switch (a.type) {
    case "op":
      return "DC operating point";
    case "dc": {
      const unit = a.source.toUpperCase().startsWith("I") ? "A" : "V";
      return `DC sweep of ${a.source} from ${q(a.start, unit)} to ${q(a.stop, unit)} in ${q(a.step, unit)} steps`;
    }
    case "ac": {
      const density = a.sweep === "lin" ? `${a.points} points` : `${a.points} points per ${a.sweep === "dec" ? "decade" : "octave"}`;
      return `AC sweep, ${density}, from ${q(a.fstart, "Hz")} to ${q(a.fstop, "Hz")}`;
    }
    case "tran":
      return `Transient, ${q(a.stop, "s")} long, printed every ${q(a.step, "s")}${a.uic ? ", from initial conditions" : ""}`;
  }
}

function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono text-body-2-regular text-text-primary">{children}</span>;
}

function SpecTable({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-2xl border border-border-button-default">
      <table className="bui-table bui-table-sm">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="text-start">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-8 first:mt-0">
      <h3 className="text-headline-semibold text-text-primary">{title}</h3>
      {children}
    </div>
  );
}

export function SpecDetails({ spec }: { spec: Spec }) {
  const allowed = Object.entries(spec.parts.allowed) as [PartKind, Record<string, unknown>][];
  const measurements = Object.entries(spec.measurements);
  const tol = spec.tolerance;

  return (
    <div>
      <Block title="Interface">
        <p className="mt-2 text-body-regular text-text-secondary">
          Define this subcircuit, ports in this order. The test bench instantiates it as the device under test.
        </p>
        <p className="mt-3 overflow-x-auto rounded-xl bg-background-secondary-default px-4 py-3" dir="ltr">
          <Mono>
            .subckt {spec.interface.subckt} {spec.interface.ports.join(" ")}
          </Mono>
        </p>
      </Block>

      <Block title="Allowed parts">
        <SpecTable head={["Element", "Kind", "Allowed", "Max"]}>
          {allowed.map(([kind, rule]) => (
            <tr key={kind}>
              <td>
                <Mono>{kind}</Mono>
              </td>
              <td>{PART_NAMES[kind]}</td>
              <td>{partRule(kind, rule)}</td>
              <td className="tabular">{typeof rule.max_count === "number" ? rule.max_count : "–"}</td>
            </tr>
          ))}
        </SpecTable>
        <p className="mt-2 text-body-2-regular text-text-tertiary">
          {spec.parts.max_total ? `At most ${spec.parts.max_total} parts in total. ` : ""}Anything not listed is rejected before simulation.
        </p>
      </Block>

      <Block title="Measurements">
        <SpecTable head={["Name", "Meaning", "Source"]}>
          {measurements.map(([name, m]) => (
            <tr key={name}>
              <td>
                <Mono>{name}</Mono>
              </td>
              <td>
                {m.label ?? name}
                {m.unit ? <span className="text-text-tertiary"> ({m.unit})</span> : null}
              </td>
              <td>{isDerived(m) ? <Mono>{m.expr}</Mono> : <span className="text-text-secondary">.meas {m.analysis}</span>}</td>
            </tr>
          ))}
        </SpecTable>
      </Block>

      <Block title="Pass conditions">
        <SpecTable head={["Check", "Metric", "Required"]}>
          {spec.constraints.map((c) => (
            <tr key={c.id}>
              <td>{c.label ?? metricLabel(spec, c.metric)}</td>
              <td>
                <Mono>{c.metric}</Mono>
              </td>
              <td className="tabular">{rangeText(spec, c.metric, c.min, c.max)}</td>
            </tr>
          ))}
          {tol && (
            <tr>
              <td>Monte Carlo yield</td>
              <td>
                <Mono>{YIELD_METRIC}</Mono>
              </td>
              <td className="tabular">at least {Number((tol.yield_min * 100).toPrecision(6))}% of builds</td>
            </tr>
          )}
        </SpecTable>
      </Block>

      {tol && (
        <Block title="Monte Carlo">
          <p className="mt-2 text-body-regular text-text-secondary text-pretty">
            Besides the nominal run, the design is built {tol.runs} more times. In each build every part gets its own random error
            within its tolerance (
            {Object.entries(tol.spread)
              .map(([k, s]) => `${PART_NAMES[k as PartKind].toLowerCase()} ±${Number((s * 100).toPrecision(4))}%`)
              .join(", ")}
            ).{" "}
            {tol.distribution === "uniform"
              ? "Errors are spread evenly across the tolerance."
              : "Errors are normally distributed with the tolerance as 3σ and clipped at it."}{" "}
            A build passes if it meets every check above. The seed is fixed (<Mono>{tol.seed}</Mono>), so a netlist always gets the
            same yield.
          </p>
        </Block>
      )}

      <Block title="Scoring">
        <p className="mt-2 text-body-regular text-text-secondary">
          {spec.score.length
            ? "Passing designs are ranked by these keys in order. Ties go to the earlier submission."
            : "Every passing design ranks equally, earliest first."}
        </p>
        <ol className="mt-3 space-y-2">
          {spec.score.map((s, i) => (
            <li key={s.metric} className="flex items-baseline gap-3 text-body-regular text-text-secondary">
              <span className="font-mono text-caption-1-medium text-signal tabular">{i + 1}</span>
              <span>
                <span className="text-text-primary">{s.label ?? metricLabel(spec, s.metric)}</span>{" "}
                <span className="text-text-tertiary">
                  (<Mono>{s.metric}</Mono>, {s.direction === "min" ? "lower" : "higher"} is better)
                </span>
              </span>
            </li>
          ))}
        </ol>
      </Block>

      <Block title="Simulation">
        <ul className="mt-3 space-y-3">
          {spec.analyses.map((a) => (
            <li key={a.type}>
              <span className="block text-body-regular text-text-secondary">{describeAnalysis(a)}</span>
              <span className="block" dir="ltr">
                <Mono>{analysisLine(a)}</Mono>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-body-2-regular text-text-tertiary">
          ngspice, {spec.limits.wall_seconds} s time limit per submission.
          {spec.library?.length ? ` Model libraries: ${spec.library.join(", ")}.` : ""}
        </p>
      </Block>
    </div>
  );
}
