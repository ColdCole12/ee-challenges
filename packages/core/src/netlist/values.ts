/**
 * SPICE number parsing, following ngspice's rules: a number, an optional scale
 * suffix (case-insensitive) and optional trailing unit letters, which are
 * ignored. Note the classic traps that this faithfully keeps:
 *   1M   = 1e-3 (milli), use 1Meg for 1e6
 *   10F  = 10e-15 (femto), the F is not "farad"
 */

/** Suffix → power of ten. Applied by shifting the decimal exponent, so 100n is exactly 1e-7. */
const SCALE_EXP: Record<string, number> = {
  t: 12,
  g: 9,
  k: 3,
  m: -3,
  u: -6,
  n: -9,
  p: -12,
  f: -15,
};

function shift(v: number, exp: number): number {
  if (exp === 0 || v === 0) return v;
  const [mant, e] = v.toExponential().split("e");
  return Number(`${mant}e${Number(e) + exp}`);
}

const NUMBER_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z]*)$/i;

/** Parses a SPICE value token. Returns null if it isn't a plain number with an optional suffix. */
export function parseSpiceNumber(token: string): number | null {
  const m = NUMBER_RE.exec(token);
  if (!m) return null;
  let base = Number(m[1]);
  const rest = m[2]!.toLowerCase();
  if (!Number.isFinite(base)) return null;
  if (rest.startsWith("meg")) base = shift(base, 6);
  else if (rest.startsWith("mil")) base *= 25.4e-6;
  else if (rest.length > 0 && rest[0]! in SCALE_EXP) base = shift(base, SCALE_EXP[rest[0]!]!);
  // Anything else (e.g. "ohm", "v") is unit text, which SPICE ignores.
  return Number.isFinite(base) ? base : null;
}

/** Shortest exact decimal form, never using SPICE suffixes, so ngspice can't misread it. */
export function formatSpiceNumber(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`not a finite number: ${v}`);
  return String(v);
}

/** Engineering display, e.g. 1500 → "1.5k", 1e-7 → "100n". */
export function formatEngineering(v: number, digits = 4): string {
  const [num, prefix] = engineeringParts(v, digits);
  return `${num}${prefix}`;
}

/** Units that take an SI prefix ("49.4 kHz"). Anything else ("dB", "µA", "%") is shown as a plain number. */
const SI_UNITS = new Set(["Hz", "V", "A", "Ω", "F", "H", "s", "W"]);

/** A value with its unit for display: 49447.2 Hz → "49.4472 kHz", 26.25 dB → "26.25 dB". */
export function formatQuantity(v: number, unit: string, digits = 4): string {
  if (!unit) return formatEngineering(v, digits);
  if (SI_UNITS.has(unit)) {
    const [num, prefix] = engineeringParts(v, digits);
    return `${num} ${prefix}${unit}`;
  }
  return `${Number(v.toPrecision(digits))} ${unit}`;
}

function engineeringParts(v: number, digits: number): [number, string] {
  if (v === 0) return [0, ""];
  const prefixes: [number, string][] = [
    [1e12, "T"],
    [1e9, "G"],
    [1e6, "M"],
    [1e3, "k"],
    [1, ""],
    [1e-3, "m"],
    [1e-6, "µ"],
    [1e-9, "n"],
    [1e-12, "p"],
    [1e-15, "f"],
  ];
  const abs = Math.abs(v);
  const [scale, prefix] = prefixes.find(([s]) => abs >= s * 0.9999999) ?? prefixes[prefixes.length - 1]!;
  return [Number((v / scale).toPrecision(digits)), prefix];
}

/** Rounds to `sig` significant figures; the grader compares and stores values at this precision. */
export function roundSig(v: number, sig = 6): number {
  if (v === 0 || !Number.isFinite(v)) return v;
  return Number(v.toPrecision(sig));
}
