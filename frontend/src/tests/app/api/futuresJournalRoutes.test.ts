import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));

import { GET as getFills, POST as postFill } from "@/app/api/futures-fills/route";
import { GET as getPosition } from "@/app/api/futures-position/[productId]/route";

const okEnvelope = () => Response.json({ success: true, data: [], error: null, meta: null });

describe("futures journal route handlers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forwards a normalized product and page when listing fills", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okEnvelope());
    vi.stubGlobal("fetch", fetchMock);

    const res = await getFills(new Request("http://localhost:3000/api/futures-fills?product_id=btc-usd&page=2"));

    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://localhost:8000/api/v1/futures-fills?product_id=BTC-USD&limit=50&page=2",
    );
  });

  it("rejects a bad product or page before calling the backend", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okEnvelope());
    vi.stubGlobal("fetch", fetchMock);

    const noProduct = await getFills(new Request("http://localhost:3000/api/futures-fills"));
    const badPage = await getFills(new Request("http://localhost:3000/api/futures-fills?product_id=BTC-USD&page=0"));
    const badPosition = await getPosition(new Request("http://localhost:3000/api/futures-position/x"), {
      params: Promise.resolve({ productId: "BTCUSD" }),
    });

    expect([noProduct.status, badPage.status, badPosition.status]).toEqual([422, 422, 422]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards a recorded fill as JSON and rejects malformed JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ success: true, data: {}, error: null, meta: null }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const created = await postFill(
      new Request("http://localhost:3000/api/futures-fills", { method: "POST", body: JSON.stringify({ trade_id: "t" }) }),
    );
    const malformed = await postFill(new Request("http://localhost:3000/api/futures-fills", { method: "POST", body: "{bad" }));

    expect(created.status).toBe(201);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8000/api/v1/futures-fills");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"trade_id":"t"}');
    expect(malformed.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("forwards the position request for a normalized product", async () => {
    const fetchMock = vi.fn().mockResolvedValue(okEnvelope());
    vi.stubGlobal("fetch", fetchMock);

    const res = await getPosition(new Request("http://localhost:3000/api/futures-position/eth-usd"), {
      params: Promise.resolve({ productId: "eth-usd" }),
    });

    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://localhost:8000/api/v1/futures-position/ETH-USD");
  });
});
