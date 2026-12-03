import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));

import { DELETE, GET as GET_ONE, PATCH } from "@/app/api/watchlists/[watchlistId]/route";
import { GET, POST } from "@/app/api/watchlists/route";

describe("/api/watchlists route handlers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forwards GET with limit=100 and optional page, rejecting invalid page with 422", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(Response.json({ success: true, data: [], error: null, meta: null })),
      );
    vi.stubGlobal("fetch", fetchMock);

    const listRes = await GET(new Request("http://localhost:3000/api/watchlists"));
    const pageRes = await GET(new Request("http://localhost:3000/api/watchlists?page=2"));
    const badRes = await GET(new Request("http://localhost:3000/api/watchlists?page=0"));

    expect(listRes.status).toBe(200);
    expect(pageRes.status).toBe(200);
    expect(badRes.status).toBe(422);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "http://localhost:8000/api/v1/watchlists?limit=100",
      "http://localhost:8000/api/v1/watchlists?limit=100&page=2",
    ]);
  });

  it("validates JSON on POST and forwards valid payloads", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json(
        { success: true, data: { id: "wl-1", name: "Core", symbols: ["BTC-USD"] }, error: null, meta: null },
        { status: 201 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const badRes = await POST(
      new Request("http://localhost:3000/api/watchlists", { method: "POST", body: "{bad" }),
    );
    const okRes = await POST(
      new Request("http://localhost:3000/api/watchlists", {
        method: "POST",
        body: JSON.stringify({ name: "Core", symbols: ["BTC-USD"] }),
      }),
    );

    expect(badRes.status).toBe(400);
    expect(okRes.status).toBe(201);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://localhost:8000/api/v1/watchlists");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
  });
});

describe("/api/watchlists/[watchlistId] route handlers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects invalid watchlist IDs with 422", async () => {
    const params = Promise.resolve({ watchlistId: "bad/id!" });

    expect((await GET_ONE(new Request("http://localhost:3000"), { params })).status).toBe(422);
    expect(
      (
        await PATCH(new Request("http://localhost:3000", { method: "PATCH", body: "{}" }), {
          params,
        })
      ).status,
    ).toBe(422);
    expect((await DELETE(new Request("http://localhost:3000"), { params })).status).toBe(422);
  });

  it("rejects malformed JSON on PATCH with 400", async () => {
    const res = await PATCH(
      new Request("http://localhost:3000", { method: "PATCH", body: "{bad" }),
      { params: Promise.resolve({ watchlistId: "wl_1" }) },
    );
    expect(res.status).toBe(400);
  });

  it("forwards GET, PATCH, and DELETE for valid IDs", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ success: true, data: { id: "wl-1", name: "Core", symbols: [] }, error: null, meta: null }),
      )
      .mockResolvedValueOnce(
        Response.json({ success: true, data: { id: "wl-1", name: "Renamed", symbols: [] }, error: null, meta: null }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    const params = Promise.resolve({ watchlistId: "wl-1" });
    const getRes = await GET_ONE(new Request("http://localhost:3000"), { params });
    const patchRes = await PATCH(
      new Request("http://localhost:3000", {
        method: "PATCH",
        body: JSON.stringify({ name: "Renamed" }),
      }),
      { params },
    );
    const deleteRes = await DELETE(new Request("http://localhost:3000"), { params });

    expect(getRes.status).toBe(200);
    expect(patchRes.status).toBe(200);
    expect(deleteRes.status).toBe(204);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "http://localhost:8000/api/v1/watchlists/wl-1",
      "http://localhost:8000/api/v1/watchlists/wl-1",
      "http://localhost:8000/api/v1/watchlists/wl-1",
    ]);
  });
});
