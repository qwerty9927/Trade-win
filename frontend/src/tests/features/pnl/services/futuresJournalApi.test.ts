import { describe, expect, it, vi } from "vitest";

import {
  fetchFuturesFills,
  fetchFuturesPosition,
  recordFuturesFill,
  reverseFuturesFill,
} from "@/features/pnl/services/futuresJournalApi";
import type { FuturesFill } from "@/features/pnl/types/futuresJournal";
import { MarketRequestError } from "@/lib/api/browserClient";

const ok = (data: unknown, status = 200) =>
  Response.json({ success: true, data, error: null, meta: null }, { status });

const NOW = new Date("2026-12-05T08:30:00.000Z");

const stored: FuturesFill = {
  trade_id: "manual-1",
  product_id: "BTC-USD",
  side: "BUY",
  price: "100",
  size: "0.5",
  commission: "0.02",
  leverage: 20,
  trade_time: "2026-12-05T08:00:00.000Z",
  trade_type: "FILL",
  original_trade_id: null,
  created_at: "2026-12-05T08:00:01.000Z",
};

function bodyOf(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

describe("futuresJournalApi", () => {
  it("loads the position and recent fills of a symbol", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(ok({ side: "FLAT" })).mockResolvedValueOnce(ok([]));

    await fetchFuturesPosition("BTC-USD", undefined, fetchMock);
    await fetchFuturesFills("BTC-USD", undefined, fetchMock);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/futures-position/BTC-USD",
      "/api/futures-fills?product_id=BTC-USD",
    ]);
  });

  it("records a fill with a fresh manual id, decimal strings and a UTC time", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(stored, 201));

    const saved = await recordFuturesFill(
      { productId: "BTC-USD", side: "BUY", price: 100, size: 0.5, fee: 0.02, leverage: 20, time: NOW },
      fetchMock,
    );

    expect(saved).toEqual(stored);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/futures-fills");
    const body = bodyOf(fetchMock);
    expect(body).toMatchObject({
      product_id: "BTC-USD",
      side: "BUY",
      price: "100",
      size: "0.5",
      commission: "0.02",
      leverage: 20,
      trade_time: "2026-12-05T08:30:00.000Z",
      trade_type: "FILL",
    });
    expect(String(body.trade_id)).toMatch(/^manual-[0-9a-f-]{36}$/);
  });

  it("writes tiny and huge numbers without exponents", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok(stored, 201));

    await recordFuturesFill(
      { productId: "SHIB-USD", side: "SELL", price: 0.0000001, size: 1e21, fee: 0, leverage: 1, time: NOW },
      fetchMock,
    );

    const body = bodyOf(fetchMock);
    expect(body.price).toBe("0.0000001");
    expect(body.size).toBe("1000000000000000000000");
  });

  it("reverses a fill by recording a REVERSAL that names it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ ...stored, trade_id: "r" }, 201));

    await reverseFuturesFill(stored, NOW, fetchMock);

    const body = bodyOf(fetchMock);
    expect(body).toMatchObject({
      product_id: "BTC-USD",
      side: "BUY",
      price: "100",
      size: "0.5",
      commission: "0",
      leverage: 20,
      trade_type: "REVERSAL",
      original_trade_id: "manual-1",
      trade_time: "2026-12-05T08:30:00.000Z",
    });
    expect(String(body.trade_id)).toMatch(/^reversal-/);
  });

  it("surfaces the backend's error message", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ success: false, data: null, error: "leverage: must be…", meta: null }, { status: 422 }),
      );

    await expect(
      recordFuturesFill(
        { productId: "BTC-USD", side: "BUY", price: 1, size: 1, fee: 0, leverage: 500, time: NOW },
        fetchMock,
      ),
    ).rejects.toEqual(new MarketRequestError("leverage: must be…", 422));
  });
});
