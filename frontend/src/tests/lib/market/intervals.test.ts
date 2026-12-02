import { describe, expect, it } from "vitest";

import {
  DEFAULT_INTERVAL,
  INTERVALS,
  intervalLabel,
  intervalSeconds,
  isInterval,
  parseInterval,
} from "@/lib/market/intervals";

describe("intervals", () => {
  it("parses supported intervals case-insensitively", () => {
    expect(parseInterval(" 15M ")).toBe("15m");
    expect(INTERVALS.every(isInterval)).toBe(true);
  });

  it("falls back to the default for unsupported or missing values", () => {
    expect(parseInterval("4h")).toBe(DEFAULT_INTERVAL);
    expect(parseInterval(null)).toBe(DEFAULT_INTERVAL);
    expect(isInterval(60)).toBe(false);
  });

  it("knows bucket sizes and toolbar labels", () => {
    expect(intervalSeconds("6h")).toBe(21_600);
    expect(intervalLabel("1d")).toBe("1D");
    expect(intervalLabel("1h")).toBe("1h");
  });
});
