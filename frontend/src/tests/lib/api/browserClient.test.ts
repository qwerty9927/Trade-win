import { describe, expect, it, vi } from "vitest";

import {
  MarketRequestError,
  fetchCandles,
  fetchData,
  fetchStats,
  fetchWatchlists,
  isAbort,
  sendRequest,
} from "@/lib/api/browserClient";

const envelope = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const ok = (data: unknown) => envelope(200, { success: true, data, error: null, meta: null });

describe("fetchData", () => {
  it("unwraps data from a successful envelope", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok([1, 2]));

    await expect(fetchData("/api/x", undefined, fetchMock)).resolves.toEqual([1, 2]);
  });

  it("throws the backend message and status on failure", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      envelope(502, { success: false, data: null, error: "Market data provider unavailable", meta: null }),
    );

    await expect(fetchData("/api/x", undefined, fetchMock)).rejects.toMatchObject({
      name: "MarketRequestError",
      message: "Market data provider unavailable",
      status: 502,
    });
  });

  it("throws on non-envelope bodies and network errors", async () => {
    const html = vi.fn().mockResolvedValue(new Response("<html>", { status: 500 }));
    const offline = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(fetchData("/api/x", undefined, html)).rejects.toBeInstanceOf(MarketRequestError);
    await expect(fetchData("/api/x", undefined, offline)).rejects.toMatchObject({ status: 0 });
  });

  it("re-throws aborts untouched", async () => {
    const abort = new DOMException("aborted", "AbortError");
    const fetchMock = vi.fn().mockRejectedValue(abort);

    await expect(fetchData("/api/x", undefined, fetchMock)).rejects.toBe(abort);
    expect(isAbort(abort)).toBe(true);
    expect(isAbort(new Error("x"))).toBe(false);
  });

  it("handles 204 No Content in sendRequest", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    await expect(sendRequest("/api/watchlists/1", { method: "DELETE" }, fetchMock)).resolves.toBeUndefined();
  });
});

describe("endpoint helpers", () => {
  it("call the same-origin API routes with encoded params", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(ok([])));

    await fetchCandles("BTC-USD", "15m", undefined, fetchMock);
    await fetchStats("ETH-EUR", undefined, fetchMock);
    await fetchWatchlists(undefined, fetchMock);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/markets/BTC-USD/candles?interval=15m",
      "/api/markets/ETH-EUR/stats",
      "/api/watchlists",
    ]);
  });

  it("asks for candles ending at an RFC 3339 time when an end is given", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(ok([])));

    await fetchCandles("BTC-USD", "1h", undefined, fetchMock, 1_795_823_999);

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/markets/BTC-USD/candles?interval=1h&end=2026-11-27T23%3A59%3A59Z",
    );
  });
});
