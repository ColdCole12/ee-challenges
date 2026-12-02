/**
 * A tiny, safe arithmetic language for derived metrics in spec.yaml, e.g.
 *   abs(f3db - 1000)      gain_1k - gain_10k      max(v_hi, -v_lo) * 1000
 *
 * Numbers, metric names, + - * / ^, unary minus, parentheses and a fixed set
 * of functions. No member access, no strings, nothing that can reach the
 * host. Evaluation returns null when any input is missing or the result is
 * not a finite number, so a failed measurement fails the constraint instead
 * of throwing.
 */

export type ExprNode =
  | { type: "num"; value: number }
  | { type: "ref"; name: string }
  | { type: "neg"; arg: ExprNode }
  | { type: "bin"; op: "+" | "-" | "*" | "/" | "^"; left: ExprNode; right: ExprNode }
  | { type: "call"; fn: FnName; args: ExprNode[] };

const FUNCTIONS = {
  abs: { arity: [1, 1], fn: (a: number[]) => Math.abs(a[0]!) },
  sqrt: { arity: [1, 1], fn: (a: number[]) => Math.sqrt(a[0]!) },
  log10: { arity: [1, 1], fn: (a: number[]) => Math.log10(a[0]!) },
  ln: { arity: [1, 1], fn: (a: number[]) => Math.log(a[0]!) },
  exp: { arity: [1, 1], fn: (a: number[]) => Math.exp(a[0]!) },
  min: { arity: [2, 8], fn: (a: number[]) => Math.min(...a) },
  max: { arity: [2, 8], fn: (a: number[]) => Math.max(...a) },
} as const;
type FnName = keyof typeof FUNCTIONS;
export const EXPR_FUNCTIONS = Object.keys(FUNCTIONS) as FnName[];

export class ExprError extends Error {}

type Token = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Token[] {
  if (src.length > 200) throw new ExprError("expression is longer than 200 characters");
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      out.push({ t: "num", v: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      out.push({ t: "id", v: id[0] });
      i += id[0].length;
      continue;
    }
    if ("+-*/^(),".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
      continue;
    }
    throw new ExprError(`unexpected character "${c}" at position ${i + 1}`);
  }
  return out;
}

/** Parses an expression. Throws ExprError with a readable message on bad input. */
export function parseExpr(src: string): ExprNode {
  const toks = tokenize(src);
  let pos = 0;
  const peek = () => toks[pos];
  const isOp = (v: string) => {
    const t = peek();
    return t?.t === "op" && t.v === v;
  };
  const expect = (v: string) => {
    if (!isOp(v)) throw new ExprError(`expected "${v}"`);
    pos++;
  };

  function expr(): ExprNode {
    let left = term();
    while (isOp("+") || isOp("-")) {
      const op = (toks[pos++] as { v: "+" | "-" }).v;
      left = { type: "bin", op, left, right: term() };
    }
    return left;
  }
  function term(): ExprNode {
    let left = unary();
    while (isOp("*") || isOp("/")) {
      const op = (toks[pos++] as { v: "*" | "/" }).v;
      left = { type: "bin", op, left, right: unary() };
    }
    return left;
  }
  function unary(): ExprNode {
    if (isOp("-")) {
      pos++;
      return { type: "neg", arg: unary() };
    }
    if (isOp("+")) {
      pos++;
      return unary();
    }
    return power();
  }
  function power(): ExprNode {
    const base = primary();
    if (isOp("^")) {
      pos++;
      return { type: "bin", op: "^", left: base, right: unary() };
    }
    return base;
  }
  function primary(): ExprNode {
    const t = peek();
    if (!t) throw new ExprError("expression ends too early");
    if (t.t === "num") {
      pos++;
      return { type: "num", value: t.v };
    }
    if (t.t === "id") {
      pos++;
      if (isOp("(")) {
        pos++;
        const name = t.v.toLowerCase();
        if (!(name in FUNCTIONS)) throw new ExprError(`unknown function "${t.v}"; available: ${EXPR_FUNCTIONS.join(", ")}`);
        const args: ExprNode[] = [];
        if (!isOp(")")) {
          args.push(expr());
          while (isOp(",")) {
            pos++;
            args.push(expr());
          }
        }
        expect(")");
        const [lo, hi] = FUNCTIONS[name as FnName].arity;
        if (args.length < lo || args.length > hi) throw new ExprError(`${name}() takes ${lo === hi ? lo : `${lo} to ${hi}`} argument(s)`);
        return { type: "call", fn: name as FnName, args };
      }
      return { type: "ref", name: t.v.toLowerCase() };
    }
    if (isOp("(")) {
      pos++;
      const inner = expr();
      expect(")");
      return inner;
    }
    throw new ExprError(`unexpected "${t.v}"`);
  }

  const node = expr();
  if (pos !== toks.length) throw new ExprError(`unexpected "${toks[pos]!.v}" after the expression`);
  return node;
}

/** Names an expression refers to, lowercased. */
export function exprRefs(node: ExprNode, into = new Set<string>()): Set<string> {
  switch (node.type) {
    case "ref":
      into.add(node.name);
      break;
    case "neg":
      exprRefs(node.arg, into);
      break;
    case "bin":
      exprRefs(node.left, into);
      exprRefs(node.right, into);
      break;
    case "call":
      node.args.forEach((a) => exprRefs(a, into));
      break;
  }
  return into;
}

/** Evaluates with the given values. Returns null if an input is missing/null or the result isn't finite. */
export function evalExpr(node: ExprNode, env: Readonly<Record<string, number | null | undefined>>): number | null {
  const v = evalNode(node, env);
  return v === null || !Number.isFinite(v) ? null : v;
}

function evalNode(node: ExprNode, env: Readonly<Record<string, number | null | undefined>>): number | null {
  switch (node.type) {
    case "num":
      return node.value;
    case "ref": {
      const v = env[node.name];
      return typeof v === "number" && Number.isFinite(v) ? v : null;
    }
    case "neg": {
      const v = evalNode(node.arg, env);
      return v === null ? null : -v;
    }
    case "bin": {
      const a = evalNode(node.left, env);
      const b = evalNode(node.right, env);
      if (a === null || b === null) return null;
      switch (node.op) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "/":
          return b === 0 ? null : a / b;
        case "^":
          return a ** b;
      }
      return null;
    }
    case "call": {
      const args: number[] = [];
      for (const a of node.args) {
        const v = evalNode(a, env);
        if (v === null) return null;
        args.push(v);
      }
      return FUNCTIONS[node.fn].fn(args);
    }
  }
}
