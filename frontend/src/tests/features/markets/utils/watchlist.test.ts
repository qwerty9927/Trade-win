import { describe, expect, it } from "vitest";

import {
  MAX_WATCHLIST_NAME_LEN,
  MAX_WATCHLIST_SYMBOLS,
  addSymbolToList,
  groupByQuote,
  hasSymbolInList,
  pickActiveWatchlist,
  removeSymbolFromList,
  validateWatchlistName,
} from "@/features/markets/utils/watchlist";
import type { Watchlist } from "@/types/market";

const makeWatchlist = (id: string, name: string): Watchlist => ({
  id,
  name,
  symbols: [],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
});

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

describe("validateWatchlistName", () => {
  it("trims valid names and rejects blank, oversized, or control-char names", () => {
    expect(validateWatchlistName("  Core Pairs  ")).toEqual({ ok: true, value: "Core Pairs" });
    expect(validateWatchlistName("   ").ok).toBe(false);
    expect(validateWatchlistName("a".repeat(MAX_WATCHLIST_NAME_LEN + 1)).ok).toBe(false);
    expect(validateWatchlistName("bad\nname").ok).toBe(false);
  });
});

describe("symbol list helpers", () => {
  it("adds normalized unique symbols and respects the max cap", () => {
    expect(addSymbolToList(["BTC-USD"], "eth-usd")).toEqual(["BTC-USD", "ETH-USD"]);
    expect(addSymbolToList(["BTC-USD"], "btc-usd")).toEqual(["BTC-USD"]);
    expect(addSymbolToList(["BTC-USD"], "invalid")).toEqual(["BTC-USD"]);

    const full = Array.from({ length: MAX_WATCHLIST_SYMBOLS }, (_, i) => `C${i}-USD`);
    expect(addSymbolToList(full, "SOL-USD")).toBe(full);
  });

  it("removes symbols case-insensitively while preserving other entries", () => {
    expect(removeSymbolFromList(["BTC-USD", "BITSTAMP:BTCUSD", "ETH-USD"], "btc-usd")).toEqual([
      "BITSTAMP:BTCUSD",
      "ETH-USD",
    ]);
    expect(removeSymbolFromList(["BITSTAMP:BTCUSD", "ETH-USD"], "bitstamp:btcusd")).toEqual([
      "ETH-USD",
    ]);
  });

  it("detects membership case-insensitively", () => {
    expect(hasSymbolInList(["BTC-USD"], "btc-usd")).toBe(true);
    expect(hasSymbolInList(["BTC-USD"], "ETH-USD")).toBe(false);
    expect(hasSymbolInList(["BTC-USD"], "bad")).toBe(false);
  });
});

describe("pickActiveWatchlist", () => {
  it("selects matching watchlist or falls back to first/null", () => {
    const w1 = makeWatchlist("1", "One");
    const w2 = makeWatchlist("2", "Two");

    expect(pickActiveWatchlist([], null)).toBeNull();
    expect(pickActiveWatchlist([w1, w2], "2")).toBe(w2);
    expect(pickActiveWatchlist([w1, w2], "missing")).toBe(w1);
    expect(pickActiveWatchlist([w1, w2], null)).toBe(w1);
  });
});
