import { describe, expect, it, vi } from "vitest";

import { loadMarkets } from "@/features/markets/services/loadMarkets";

const envelope = (status: number, body: unknown) => Response.json(body, { status });

describe("loadMarkets", () => {
  it("returns the market list on success", async () => {
    const markets = [{ id: "BTC-USD" }];
    const fetchMock = vi
      .fn()
      .mockResolvedValue(envelope(200, { success: true, data: markets, error: null, meta: null }));

    await expect(loadMarkets(fetchMock)).resolves.toEqual({ ok: true, markets });
  });

  it("returns the backend error instead of throwing", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      envelope(502, { success: false, data: null, error: "Market data provider unavailable", meta: null }),
    );

    await expect(loadMarkets(fetchMock)).resolves.toEqual({
      ok: false,
      error: "Market data provider unavailable",
    });
  });

  it("reports an unreachable backend", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));

    await expect(loadMarkets(fetchMock)).resolves.toEqual({
      ok: false,
      error: "Backend unreachable: ECONNREFUSED",
    });
  });
});
