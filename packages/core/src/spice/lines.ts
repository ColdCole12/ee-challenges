/**
 * Minimal SPICE line reader used for static checks on trusted harness files.
 * It is NOT the submission sanitizer: submissions go through the strict
 * parser in the grader, which rejects anything it does not understand.
 */

export interface SpiceLine {
  /** 1-based line number where the logical line starts. */
  line: number;
  /** Logical line with continuations joined and comments removed. */
  text: string;
}

/**
 * Splits a netlist into logical lines: joins `+` continuation lines, drops
 * full-line `*` comments and blank lines, strips inline `;` and ` $ ` comments.
 * When `skipTitle` is true the first physical line is treated as the title
 * (SPICE convention for top-level decks) and dropped.
 */
export function spiceLines(source: string, opts: { skipTitle?: boolean } = {}): SpiceLine[] {
  const physical = source.replace(/\r\n?/g, "\n").split("\n");
  const out: SpiceLine[] = [];
  physical.forEach((raw, i) => {
    if (opts.skipTitle && i === 0) return;
    const text = stripInlineComment(raw).trim();
    if (text === "" || text.startsWith("*")) return;
    const last = out[out.length - 1];
    if (text.startsWith("+") && last) {
      last.text = `${last.text} ${text.slice(1).trim()}`.trim();
      return;
    }
    out.push({ line: i + 1, text });
  });
  return out;
}

function stripInlineComment(raw: string): string {
  let s = raw;
  const semi = s.indexOf(";");
  if (semi >= 0) s = s.slice(0, semi);
  const dollar = s.search(/\s\$\s|\s\$$/);
  if (dollar >= 0) s = s.slice(0, dollar);
  return s;
}

/** Lowercased first token of a logical line, e.g. ".meas", "x1", "r1". */
export function firstToken(line: SpiceLine): string {
  return (line.text.split(/\s+/)[0] ?? "").toLowerCase();
}

export function tokens(line: SpiceLine): string[] {
  return line.text.split(/\s+/).filter(Boolean);
}
