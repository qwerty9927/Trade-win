import { describe, expect, it, vi } from "vitest";

import {
  createWatchlist,
  deleteWatchlist,
  fetchAllWatchlists,
  updateWatchlist,
} from "@/features/markets/services/watchlistsApi";
import { MarketRequestError } from "@/lib/api/browserClient";

const envelope = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const ok = (data: unknown, status = 200) =>
  envelope(status, { success: true, data, error: null, meta: null });

describe("watchlistsApi", () => {
  it("follows pages until meta.total is reached", async () => {
    const page = (ids: string[], pageNo: number, total: number) =>
      envelope(200, {
        success: true,
        data: ids.map((id) => ({ id, name: id, symbols: [], created_at: "", updated_at: "" })),
        error: null,
        meta: { total, page: pageNo, limit: 2 },
      });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page(["w1", "w2"], 1, 3))
      .mockResolvedValueOnce(page(["w3"], 2, 3));

    const items = await fetchAllWatchlists(undefined, fetchMock);

    expect(items.map((w) => w.id)).toEqual(["w1", "w2", "w3"]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/watchlists",
      "/api/watchlists?page=2",
    ]);
  });

  it("stops paging when an empty page is returned", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        envelope(200, {
          success: true,
          data: [{ id: "w1", name: "Core", symbols: [] }],
          error: null,
          meta: { total: 4, page: 1, limit: 1 },
        }),
      )
      .mockResolvedValueOnce(
        envelope(200, {
          success: true,
          data: [],
          error: null,
          meta: { total: 4, page: 2, limit: 1 },
        }),
      );

    const items = await fetchAllWatchlists(undefined, fetchMock);

    expect(items.map((w) => w.id)).toEqual(["w1"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("creates, updates, and deletes a watchlist", async () => {
    const sample = { id: "w1", name: "Core", symbols: ["BTC-USD"], created_at: "", updated_at: "" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok(sample, 201))
      .mockResolvedValueOnce(ok({ ...sample, name: "Majors" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(
      createWatchlist({ name: "Core", symbols: ["BTC-USD"] }, fetchMock),
    ).resolves.toEqual(sample);
    await expect(updateWatchlist("w1", { name: "Majors" }, fetchMock)).resolves.toMatchObject({
      name: "Majors",
    });
    await expect(deleteWatchlist("w1", fetchMock)).resolves.toBeUndefined();
  });

  it("throws MarketRequestError on API failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        envelope(409, { success: false, data: null, error: "Watchlist 'Core' already exists", meta: null }),
      );

    await expect(createWatchlist({ name: "Core" }, fetchMock)).rejects.toMatchObject({
      name: "MarketRequestError",
      message: "Watchlist 'Core' already exists",
      status: 409,
    });
    await expect(createWatchlist({ name: "Core" }, fetchMock)).rejects.toBeInstanceOf(
      MarketRequestError,
    );
  });
});
