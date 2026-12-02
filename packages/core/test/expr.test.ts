import { describe, expect, it } from "vitest";
import { ExprError, evalExpr, exprRefs, parseExpr } from "../src/expr";

const run = (src: string, env: Record<string, number | null> = {}) => evalExpr(parseExpr(src), env);

describe("expression language", () => {
  it.each([
    ["1 + 2 * 3", 7],
    ["(1 + 2) * 3", 9],
    ["2 ^ 3 ^ 2", 512],
    ["-2 ^ 2", -4],
    ["10 - 4 - 3", 3],
    ["8 / 4 / 2", 1],
    ["abs(-3.5)", 3.5],
    ["max(1, 5, 3)", 5],
    ["min(2, -1)", -1],
    ["sqrt(16) + log10(1000)", 7],
    ["1.5e3 / 1e-3", 1.5e6],
    ["+3", 3],
  ])("%s = %d", (src, want) => {
    expect(run(src)).toBeCloseTo(want, 12);
  });

  it("reads metric names case-insensitively", () => {
    expect(run("abs(F3DB - 1000)", { f3db: 1008.1 })).toBeCloseTo(8.1, 9);
    expect([...exprRefs(parseExpr("abs(F3db - x) + part_count"))].sort()).toEqual(["f3db", "part_count", "x"]);
  });

  it("returns null for missing inputs, division by zero and non-finite results", () => {
    expect(run("a + 1", {})).toBeNull();
    expect(run("a + 1", { a: null })).toBeNull();
    expect(run("1 / 0")).toBeNull();
    expect(run("sqrt(-1)")).toBeNull();
    expect(run("ln(0)")).toBeNull();
  });

  it.each([
    ["", /ends too early/],
    ["1 +", /ends too early/],
    ["(1", /expected "\)"/],
    ["1 2", /unexpected "2"/],
    ["foo(1)", /unknown function/],
    ["abs(1, 2)", /takes 1/],
    ["max(1)", /takes 2 to 8/],
    ["a.b", /unexpected character "\."/],
    ["process.exit(1)", /unexpected character "\."/],
    ["constructor['x']", /unexpected character "\["/],
    ["'s'", /unexpected character/],
    ["x".repeat(201), /longer than 200/],
  ])("rejects %j", (src, msg) => {
    expect(() => parseExpr(src)).toThrow(ExprError);
    expect(() => parseExpr(src)).toThrow(msg);
  });

  it("can't reach prototype properties through names", () => {
    expect(run("constructor + 1", {})).toBeNull();
    expect(run("__proto__ + 1", {})).toBeNull();
  });
});
