import { describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch, getHealth } from "@/lib/api/backendClient";

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("apiFetch", () => {
  it("returns the envelope on success and sends JSON headers", async () => {
    const body = { success: true, data: { id: "1" }, error: null, meta: null };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, body));

    const result = await apiFetch("/watchlists/1", {}, fetchMock);

    expect(result).toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/watchlists/1",
      expect.objectContaining({ headers: { "Content-Type": "application/json" } }),
    );
  });

  it("returns an empty envelope for 204 responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    await expect(apiFetch("/watchlists/1", { method: "DELETE" }, fetchMock)).resolves.toEqual({
      success: true, data: null, error: null, meta: null,
    });
  });

  it("throws ApiError with the backend message on 4xx", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(404, { success: false, data: null, error: "Not found", meta: null }));

    await expect(apiFetch("/watchlists/x", {}, fetchMock)).rejects.toMatchObject({
      name: "ApiError", message: "Not found", status: 404,
    });
  });

  it("throws ApiError when the body is not an envelope", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("<html>", { status: 502 }));

    await expect(apiFetch("/health", {}, fetchMock)).rejects.toBeInstanceOf(ApiError);
  });

  it("throws ApiError with status 0 when the backend is unreachable", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));

    await expect(apiFetch("/health", {}, fetchMock)).rejects.toMatchObject({
      status: 0, message: "Backend unreachable: ECONNREFUSED",
    });
  });
});

describe("getHealth", () => {
  it("returns the degraded envelope on 503 instead of throwing", async () => {
    const body = { success: false, data: { status: "degraded", database: "down" }, error: "Database unreachable", meta: null };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(503, body));

    await expect(getHealth(fetchMock)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/health",
      expect.objectContaining({ cache: "no-store" }),
    );
  });
});
