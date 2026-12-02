import { describe, expect, it } from "vitest";
import { E_SERIES_VALUES, inSeries, nearestInSeries } from "../src/netlist/eseries";
import { formatEngineering, formatQuantity, formatSpiceNumber, parseSpiceNumber, roundSig } from "../src/netlist/values";

describe("parseSpiceNumber", () => {
  it.each([
    ["1500", 1500],
    ["1.5k", 1500],
    ["1.5K", 1500],
    ["100n", 100e-9],
    ["100nF", 100e-9],
    ["4.7u", 4.7e-6],
    ["22p", 22e-12],
    ["1Meg", 1e6],
    ["1MEG", 1e6],
    ["1M", 1e-3],
    ["10F", 10e-15],
    ["2mil", 50.8e-6],
    ["1e3", 1000],
    ["1.5e-3", 1.5e-3],
    [".5", 0.5],
    ["-2.5", -2.5],
    ["10ohm", 10],
    ["3v", 3],
    ["1T", 1e12],
    ["1G", 1e9],
  ])("%s → %d", (tok, want) => {
    expect(parseSpiceNumber(tok)).toBeCloseTo(want, 20);
    expect(parseSpiceNumber(tok)! / want).toBeCloseTo(1, 12);
  });

  it.each(["", "k", "1.2.3", "{1k}", "1k*2", "abc", "1e400", "1,5k", "0x10", "1 k", "NaN", "Infinity"])("rejects %j", (tok) => {
    expect(parseSpiceNumber(tok)).toBeNull();
  });

  it("formats without suffixes so ngspice can't misread them", () => {
    for (const v of [1500, 1e-7, 4.7e-9, 1e6, 0.001, 123456789.5]) {
      const s = formatSpiceNumber(v);
      expect(s).toMatch(/^-?[0-9.]+(e[+-]\d+)?$/);
      expect(parseSpiceNumber(s)).toBe(v);
    }
    expect(() => formatSpiceNumber(Infinity)).toThrow();
  });

  it("formats engineering values for messages", () => {
    expect(formatEngineering(1500)).toBe("1.5k");
    expect(formatEngineering(1e-7)).toBe("100n");
    expect(formatEngineering(4.7e-6)).toBe("4.7µ");
    expect(formatEngineering(1e6)).toBe("1M");
  });

  it("formats quantities with SI prefixes only on SI units", () => {
    expect(formatQuantity(49447.2, "Hz", 6)).toBe("49.4472 kHz");
    expect(formatQuantity(8.06, "Hz")).toBe("8.06 Hz");
    expect(formatQuantity(3.30236, "V", 6)).toBe("3.30236 V");
    expect(formatQuantity(-0.000173229, "A", 6)).toBe("-173.229 µA");
    expect(formatQuantity(26.2505, "dB", 6)).toBe("26.2505 dB");
    expect(formatQuantity(173.229, "µA", 6)).toBe("173.229 µA");
    expect(formatQuantity(1500, "")).toBe("1.5k");
  });

  it("rounds to significant figures", () => {
    expect(roundSig(1008.1049)).toBe(1008.1);
    expect(roundSig(-0.000133998123)).toBe(-0.000133998);
    expect(roundSig(0)).toBe(0);
  });
});

describe("E-series", () => {
  it("has the right sizes", () => {
    expect(Object.fromEntries(Object.entries(E_SERIES_VALUES).map(([k, v]) => [k, v.length]))).toEqual({
      E3: 3,
      E6: 6,
      E12: 12,
      E24: 24,
      E48: 48,
      E96: 96,
      E192: 192,
    });
  });

  it("E192 by formula agrees with the published E96 on every second value", () => {
    const evens = E_SERIES_VALUES.E192.filter((_, i) => i % 2 === 0);
    expect(evens).toEqual(E_SERIES_VALUES.E96);
  });

  it.each([
    [1500, "E24", true],
    [1600, "E24", true],
    [1600, "E12", false],
    [1e-7, "E12", true],
    [4.7e-9, "E6", true],
    [4.3e3, "E24", true],
    [4.3e3, "E12", false],
    [1591.5, "E24", false],
    [10, "E3", true],
    [1e6, "E24", true],
    [9.1e5, "E24", true],
    [1.02e3, "E96", true],
    [1.02e3, "E48", false],
    [0, "E24", false],
    [-1000, "E24", false],
  ] as const)("%d in %s: %s", (v, s, want) => {
    expect(inSeries(v, s)).toBe(want);
  });

  it("suggests the neighbours of an off-series value", () => {
    expect(nearestInSeries(1591.5, "E24")).toEqual([1500, 1600]);
    expect(nearestInSeries(9.5e3, "E12")).toEqual([8200, 10000]);
  });
});
