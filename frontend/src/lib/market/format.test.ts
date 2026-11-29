import { describe, expect, it } from "vitest";

import {
  decimalsFor,
  formatChange,
  formatPercent,
  formatPrice,
  formatUtcClock,
  formatVolume,
  trendOf,
} from "@/lib/market/format";

describe("format", () => {
  it("derives decimals from the price increment", () => {
    expect(decimalsFor("0.01")).toBe(2);
    expect(decimalsFor("0.00010000")).toBe(4);
    expect(decimalsFor("1")).toBe(0);
    expect(decimalsFor("0.000000001")).toBe(8);
    expect(decimalsFor(undefined)).toBe(0);
  });

  it("formats prices with grouping and the market's precision", () => {
    expect(formatPrice("59320", "0.01")).toBe("59,320.00");
    expect(formatPrice(0.52141, "0.0001")).toBe("0.5214");
    expect(formatPrice("abc")).toBe("—");
  });

  it("formats signed percentages and changes", () => {
    expect(formatPercent("1.45")).toBe("+1.45%");
    expect(formatPercent("-0.92")).toBe("-0.92%");
    expect(formatPercent("0")).toBe("0.00%");
    expect(formatPercent("x")).toBe("—");
    expect(formatChange("-553", "0.01")).toBe("-553.00");
    expect(formatChange("12.5", "0.1")).toBe("+12.5");
    expect(formatChange("x")).toBe("—");
  });

  it("compacts large volumes only", () => {
    expect(formatVolume("8412.371")).toBe("8,412.37");
    expect(formatVolume("1240000")).toBe("1.24M");
    expect(formatVolume("n/a")).toBe("—");
  });

  it("classifies trends and formats a UTC clock", () => {
    expect([trendOf("1"), trendOf("-0.1"), trendOf("0"), trendOf("x")]).toEqual([
      "up",
      "down",
      "flat",
      "flat",
    ]);
    expect(formatUtcClock(new Date("2026-11-29T15:22:27.900Z"))).toBe("15:22:27 UTC");
  });
});
