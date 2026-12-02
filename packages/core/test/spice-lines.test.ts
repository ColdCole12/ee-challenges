import { describe, expect, it } from "vitest";
import { firstToken, spiceLines } from "../src/spice/lines";

describe("spiceLines", () => {
  it("joins continuation lines and keeps the starting line number", () => {
    const lines = spiceLines("R1 a b\n+ 1k\n\nC1 b 0\n+ 10n\n+ IC=0\n");
    expect(lines).toEqual([
      { line: 1, text: "R1 a b 1k" },
      { line: 4, text: "C1 b 0 10n IC=0" },
    ]);
  });

  it("drops full-line and inline comments", () => {
    const lines = spiceLines("* title-ish comment\nR1 a b 1k ; note\nR2 b 0 2k $ note\n   * indented comment\n");
    expect(lines.map((l) => l.text)).toEqual(["R1 a b 1k", "R2 b 0 2k"]);
  });

  it("can skip a title line", () => {
    expect(spiceLines(".control is a title here\nR1 a b 1k", { skipTitle: true }).map((l) => l.text)).toEqual(["R1 a b 1k"]);
  });

  it("handles CRLF and lowercases the first token", () => {
    const [l] = spiceLines(".MEAS ac f3db WHEN vdb(out)=-3\r\n");
    expect(l && firstToken(l)).toBe(".meas");
  });
});
