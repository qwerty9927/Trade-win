import { describe, expect, it } from "vitest";

import { ALL_QUOTES, filterMarkets, moveHighlight, topQuotes } from "@/features/markets/utils/symbolPicker";
import type { Market } from "@/types/market";

const market = (id: string, baseName: string): Market => {
  const [base, quote] = id.split("-");
  return {
    id,
    base,
    quote,
    base_name: baseName,
    quote_name: quote,
    description: `${baseName} / ${quote}`,
    price_increment: "0.01",
  };
};

const MARKETS = [
  market("WBTC-BTC", "Wrapped Bitcoin"),
  market("BTC-USD", "Bitcoin"),
  market("BTC-EUR", "Bitcoin"),
  market("ETH-USD", "Ether"),
  market("SOL-USD", "Solana"),
  market("ETH-EUR", "Ether"),
];

describe("topQuotes", () => {
  it("orders quote currencies by frequency then name", () => {
    expect(topQuotes(MARKETS)).toEqual(["USD", "EUR", "BTC"]);
    expect(topQuotes(MARKETS, 1)).toEqual(["USD"]);
  });
});

describe("filterMarkets", () => {
  it("ranks exact base matches first, then the rest alphabetically", () => {
    const ids = filterMarkets(MARKETS, ALL_QUOTES, " BTC ").map((m) => m.id);

    expect(ids).toEqual(["BTC-EUR", "BTC-USD", "WBTC-BTC"]);
  });

  it("filters by quote and by base name", () => {
    expect(filterMarkets(MARKETS, "EUR", "ether").map((m) => m.id)).toEqual(["ETH-EUR"]);
    expect(filterMarkets(MARKETS, "USD", "").map((m) => m.id)).toEqual([
      "BTC-USD",
      "ETH-USD",
      "SOL-USD",
    ]);
  });

  it("prefers id-prefix matches over substring matches", () => {
    const ids = filterMarkets([market("XETH-USD", "X"), market("ETHFI-USD", "Ether.fi")], ALL_QUOTES, "eth")
      .map((m) => m.id);

    expect(ids).toEqual(["ETHFI-USD", "XETH-USD"]);
  });
});

describe("moveHighlight", () => {
  it("wraps around in both directions", () => {
    expect(moveHighlight(0, -1, 3)).toBe(2);
    expect(moveHighlight(2, 1, 3)).toBe(0);
    expect(moveHighlight(0, 1, 0)).toBe(-1);
  });
});
