import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));

import { DELETE, GET, PATCH } from "@/app/api/drawings/route";

describe("/api/drawings route handlers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forwards a valid page on GET and rejects an invalid one with 422", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ success: true, data: [], error: null, meta: null }));
    vi.stubGlobal("fetch", fetchMock);

    const okRes = await GET(new Request("http://localhost:3000/api/drawings?product_id=btc-usd&page=3"));
    const badRes = await GET(new Request("http://localhost:3000/api/drawings?product_id=BTC-USD&page=0"));
    const nanRes = await GET(new Request("http://localhost:3000/api/drawings?product_id=BTC-USD&page=x"));

    expect(okRes.status).toBe(200);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://localhost:8000/api/v1/drawings?product_id=BTC-USD&limit=100&page=3",
    );
    expect(badRes.status).toBe(422);
    expect(nanRes.status).toBe(422);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid product_id on PATCH and DELETE with 422", async () => {
    const patchRes = await PATCH(
      new Request("http://localhost:3000/api/drawings?product_id=bad", {
        method: "PATCH",
        body: JSON.stringify({ visible: false }),
      }),
    );
    const deleteRes = await DELETE(
      new Request("http://localhost:3000/api/drawings?product_id=bad", { method: "DELETE" }),
    );

    expect(patchRes.status).toBe(422);
    expect(deleteRes.status).toBe(422);
  });

  it("rejects malformed JSON on PATCH with 400", async () => {
    const res = await PATCH(
      new Request("http://localhost:3000/api/drawings?product_id=BTC-USD", {
        method: "PATCH",
        body: "{bad",
      }),
    );

    expect(res.status).toBe(400);
  });

  it("forwards normalized PATCH and DELETE requests to backend", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          data: { updated: 2, visible: false },
          error: null,
          meta: null,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          data: { deleted: 2 },
          error: null,
          meta: null,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const patchRes = await PATCH(
      new Request("http://localhost:3000/api/drawings?product_id=btc-usd", {
        method: "PATCH",
        body: JSON.stringify({ visible: false }),
      }),
    );
    const deleteRes = await DELETE(
      new Request("http://localhost:3000/api/drawings?product_id=btc-usd", { method: "DELETE" }),
    );

    expect(patchRes.status).toBe(200);
    await expect(patchRes.json()).resolves.toMatchObject({
      success: true,
      data: { updated: 2, visible: false },
    });
    expect(deleteRes.status).toBe(200);
    await expect(deleteRes.json()).resolves.toMatchObject({
      success: true,
      data: { deleted: 2 },
    });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://localhost:8000/api/v1/drawings?product_id=BTC-USD",
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "PATCH" });
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "http://localhost:8000/api/v1/drawings?product_id=BTC-USD",
    );
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: "DELETE" });
  });
});
