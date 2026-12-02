import { describe, expect, it } from "vitest";

import { groupByQuote } from "@/features/markets/utils/watchlist";

describe("groupByQuote", () => {
  it("groups valid ids by quote in first-seen order and skips others", () => {
    const groups = groupByQuote(["BTC-USD", "eth-usd", "BITSTAMP:BTCUSD", "BTC-USDC", "BTC-USD"]);

    expect(groups).toEqual([
      { quote: "USD", symbols: ["BTC-USD", "ETH-USD"] },
      { quote: "USDC", symbols: ["BTC-USDC"] },
    ]);
  });

  it("returns no groups for an empty or invalid list", () => {
    expect(groupByQuote(["BTCUSD"])).toEqual([]);
  });
});
