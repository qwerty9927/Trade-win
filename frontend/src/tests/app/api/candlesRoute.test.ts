import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));

import { GET } from "@/app/api/markets/[productId]/candles/route";

const params = (productId: string) => ({ params: Promise.resolve({ productId }) });

describe("/api/markets/[productId]/candles route", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forwards a valid end and rejects a malformed one with 422", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(Response.json({ success: true, data: [], error: null, meta: null })),
      );
    vi.stubGlobal("fetch", fetchMock);
    const base = "http://localhost:3000/api/markets/btc-usd/candles";

    const okRes = await GET(new Request(`${base}?interval=5m&end=2026-11-27T19:59:59Z`), params("btc-usd"));
    const plainRes = await GET(new Request(`${base}?interval=5m`), params("btc-usd"));
    const badRes = await GET(new Request(`${base}?interval=5m&end=yesterday`), params("btc-usd"));

    expect(okRes.status).toBe(200);
    expect(plainRes.status).toBe(200);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "http://localhost:8000/api/v1/markets/BTC-USD/candles?interval=5m&end=2026-11-27T19%3A59%3A59Z",
      "http://localhost:8000/api/v1/markets/BTC-USD/candles?interval=5m",
    ]);
    expect(badRes.status).toBe(422);
  });
});
