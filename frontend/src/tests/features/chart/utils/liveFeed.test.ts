import { describe, expect, it } from "vitest";

import {
  type LiveTrade,
  MAX_BARS,
  applyTrade,
  liveSocketUrl,
  parseLiveMessage,
  reconnectDelay,
  secondsUntil,
  tickerToStats,
} from "@/features/chart/utils/liveFeed";
import type { ChartBar } from "@/lib/market/candles";

const trade = (time: number, price: number, size = 1): LiveTrade => ({
  productId: "BTC-USD",
  tradeId: 1,
  time,
  price,
  size,
});

const bar = (time: number, close: number): ChartBar => ({
  time,
  open: 100,
  high: 110,
  low: 90,
  close,
  volume: 2,
});

describe("parseLiveMessage", () => {
  it("parses status, trade, ticker and lagged frames", () => {
    expect(parseLiveMessage('{"type":"status","state":"live"}')).toEqual({
      type: "status",
      state: "live",
    });
    expect(
      parseLiveMessage(
        JSON.stringify({
          type: "trade",
          product_id: "BTC-USD",
          trade_id: 42,
          time: "2026-11-29T12:00:01.500000Z",
          price: "59000.10",
          size: "0.25",
          side: "sell",
        }),
      ),
    ).toEqual({
      type: "trade",
      trade: { productId: "BTC-USD", tradeId: 42, time: 1_795_953_601.5, price: 59000.1, size: 0.25 },
    });
    expect(
      parseLiveMessage(
        JSON.stringify({
          type: "ticker",
          product_id: "BTC-USD",
          price: "10",
          open_24h: "8",
          high_24h: "11",
          low_24h: "7",
          volume_24h: "3",
        }),
      ),
    ).toMatchObject({ type: "ticker", ticker: { price: "10", open24h: "8" } });
    expect(parseLiveMessage('{"type":"lagged"}')).toEqual({ type: "lagged" });
  });

  it("rejects malformed or unknown frames", () => {
    for (const raw of [
      "not json",
      "[]",
      '{"type":"status","state":"sleeping"}',
      '{"type":"trade","product_id":"BTC-USD","trade_id":1.5,"time":"x","price":"1","size":"1"}',
      '{"type":"ticker","product_id":"BTC-USD","price":"NaN"}',
      '{"type":"l2update"}',
      42,
    ]) {
      expect(parseLiveMessage(raw)).toBeNull();
    }
  });
});

describe("applyTrade", () => {
  const bars = [bar(0, 100), bar(60, 105)];

  it("updates the current bucket without mutating the input", () => {
    const next = applyTrade(bars, trade(90, 120, 0.5), 60);

    expect(next.at(-1)).toEqual({ time: 60, open: 100, high: 120, low: 90, close: 120, volume: 2.5 });
    expect(next[0]).toBe(bars[0]);
    expect(bars[1].close).toBe(105);
  });

  it("opens a new bucket and ignores late trades", () => {
    expect(applyTrade(bars, trade(125, 80, 3), 60).at(-1)).toEqual({
      time: 120,
      open: 80,
      high: 80,
      low: 80,
      close: 80,
      volume: 3,
    });
    expect(applyTrade(bars, trade(10, 1), 60)).toBe(bars);
    expect(applyTrade([], trade(61, 5), 60)).toHaveLength(1);
  });
});

describe("helpers", () => {
  it("backs off exponentially with jitter, capped at 30s", () => {
    expect(reconnectDelay(0, () => 1)).toBe(1_000);
    expect(reconnectDelay(2, () => 0)).toBe(2_000);
    expect(reconnectDelay(10, () => 1)).toBe(30_000);
  });

  it("builds socket URLs and maps tickers to stats", () => {
    expect(liveSocketUrl("ws://x/api/v1/ws/markets", "BTC-USD")).toBe(
      "ws://x/api/v1/ws/markets/BTC-USD",
    );
    const ticker = {
      productId: "BTC-USD",
      price: "90",
      open24h: "100",
      high24h: "101",
      low24h: "89",
      volume24h: "5",
    };
    expect(tickerToStats(ticker)).toMatchObject({ last: "90", change: "-10", change_percent: "-10.00" });
    expect(tickerToStats({ ...ticker, open24h: "0" }).change_percent).toBe("0");
  });
});

describe("limits", () => {
  it("caps the number of bars kept in memory", () => {
    const many = Array.from({ length: MAX_BARS }, (_, i) => bar(i * 60, 100));

    const next = applyTrade(many, trade(MAX_BARS * 60, 1), 60);

    expect(next).toHaveLength(MAX_BARS);
    expect(next.at(-1)?.time).toBe(MAX_BARS * 60);
  });

  it("only accepts plain decimal strings", () => {
    for (const price of ["", " ", "0x10", "1e3", "Infinity"]) {
      const raw = JSON.stringify({
        type: "ticker",
        product_id: "BTC-USD",
        price,
        open_24h: "1",
        high_24h: "1",
        low_24h: "1",
        volume_24h: "1",
      });
      expect(parseLiveMessage(raw)).toBeNull();
    }
  });
});

describe("secondsUntil", () => {
  it("rounds the remaining time up to whole seconds", () => {
    expect(secondsUntil(10_000, 7_500)).toBe(3);
    expect(secondsUntil(10_000, 9_001)).toBe(1);
  });

  it("never goes below zero once the moment has passed", () => {
    expect(secondsUntil(10_000, 10_000)).toBe(0);
    expect(secondsUntil(10_000, 12_000)).toBe(0);
  });
});
