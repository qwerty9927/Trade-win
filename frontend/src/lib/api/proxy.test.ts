import { describe, expect, it, vi } from "vitest";

import { failure, proxyGet, proxyRequest } from "@/lib/api/proxy";

const BACKEND = "http://localhost:8000/api/v1";

describe("proxyGet", () => {
  it("relays the backend envelope and status", async () => {
    const body = { success: false, data: null, error: "Market 'X-Y' not found", meta: null };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(body, { status: 404 }));

    const response = await proxyGet("/markets/X-Y/stats", fetchMock);

    expect(fetchMock).toHaveBeenCalledWith(
      `${BACKEND}/markets/X-Y/stats`,
      expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }),
    );
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual(body);
  });

  it("maps a non-envelope reply to 502 and a network error to 503", async () => {
    const html = vi.fn().mockResolvedValue(new Response("<html>", { status: 200 }));
    const down = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));

    expect((await proxyGet("/x", html)).status).toBe(502);
    const unreachable = await proxyGet("/x", down);
    expect(unreachable.status).toBe(503);
    await expect(unreachable.json()).resolves.toMatchObject({ error: "Backend unreachable" });
  });
  it("passes through 204 No Content replies", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    const response = await proxyRequest("/drawings/abc", { method: "DELETE" }, fetchMock);

    expect(response.status).toBe(204);
  });
});

describe("failure", () => {
  it("builds an error envelope", async () => {
    const response = failure(422, "bad");

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({
      success: false,
      data: null,
      error: "bad",
      meta: null,
    });
  });
});
