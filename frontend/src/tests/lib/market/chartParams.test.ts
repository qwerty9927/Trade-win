import { describe, expect, it } from "vitest";

import {
  DEFAULT_SYMBOL,
  chartHref,
  normalizeProductId,
  parseChartParams,
} from "@/lib/market/chartParams";

describe("normalizeProductId", () => {
  it("upper-cases valid BASE-QUOTE ids", () => {
    expect(normalizeProductId(" eth-eur ")).toBe("ETH-EUR");
  });

  it("rejects malformed ids", () => {
    for (const raw of ["BTCUSD", "BITSTAMP:BTCUSD", "BTC-USD-X", "", undefined, "../x-y"]) {
      expect(normalizeProductId(raw)).toBeNull();
    }
  });
});

describe("parseChartParams", () => {
  it("reads symbol and interval, taking the first of repeated params", () => {
    expect(parseChartParams({ symbol: ["sol-usd", "x"], interval: "1D" })).toEqual({
      symbol: "SOL-USD",
      interval: "1d",
    });
  });

  it("falls back to defaults for missing or invalid values", () => {
    expect(parseChartParams({ symbol: "nope", interval: "7m" })).toEqual({
      symbol: DEFAULT_SYMBOL,
      interval: "1h",
    });
  });

  it("builds a shareable chart link", () => {
    expect(chartHref({ symbol: "BTC-USD", interval: "15m" })).toBe(
      "/chart?symbol=BTC-USD&interval=15m",
    );
  });
});
