import { describe, expect, it, vi } from "vitest";

import {
  clearDrawings,
  createDrawing,
  deleteDrawing,
  fetchDrawings,
  setDrawingsVisibility,
  updateDrawing,
} from "@/features/drawings/services/drawingsApi";
import { MarketRequestError } from "@/lib/api/browserClient";

const envelope = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const ok = (data: unknown, status = 200) =>
  envelope(status, { success: true, data, error: null, meta: null });

describe("drawings client", () => {
  it("lists drawings for a product and optional interval", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(ok([])));

    await fetchDrawings("BTC-USD", "1h", undefined, fetchMock);
    await fetchDrawings("BTC-USD", null, undefined, fetchMock);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/drawings?product_id=BTC-USD&interval=1h",
      "/api/drawings?product_id=BTC-USD",
    ]);
  });

  it("follows pages until every drawing reported by meta.total is loaded", async () => {
    const page = (ids: string[], pageNo: number, total: number) =>
      envelope(200, {
        success: true,
        data: ids.map((id) => ({ id })),
        error: null,
        meta: { total, page: pageNo, limit: 2 },
      });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page(["a", "b"], 1, 5))
      .mockResolvedValueOnce(page(["c", "d"], 2, 5))
      .mockResolvedValueOnce(page(["e"], 3, 5));

    const drawings = await fetchDrawings("BTC-USD", null, undefined, fetchMock);

    expect(drawings.map((d) => d.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/drawings?product_id=BTC-USD",
      "/api/drawings?product_id=BTC-USD&page=2",
      "/api/drawings?product_id=BTC-USD&page=3",
    ]);
  });

  it("stops paging when a page comes back empty", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        envelope(200, {
          success: true,
          data: [{ id: "a" }],
          error: null,
          meta: { total: 3, page: 1, limit: 1 },
        }),
      )
      .mockResolvedValueOnce(
        envelope(200, {
          success: true,
          data: [],
          error: null,
          meta: { total: 3, page: 2, limit: 1 },
        }),
      );

    const drawings = await fetchDrawings("BTC-USD", null, undefined, fetchMock);

    expect(drawings.map((d) => d.id)).toEqual(["a"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("creates, patches, deletes, and clears drawings", async () => {
    const sample = { id: "d1", product_id: "BTC-USD", tool: "trendline" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok(sample, 201))
      .mockResolvedValueOnce(ok({ ...sample, locked: true }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(ok({ deleted: 2 }));

    await expect(
      createDrawing(
        {
          product_id: "BTC-USD",
          tool: "trendline",
          anchors: [
            { time: 1700000000, price: "60000" },
            { time: 1700003600, price: "61000" },
          ],
        },
        fetchMock,
      ),
    ).resolves.toEqual(sample);

    await expect(updateDrawing("d1", { locked: true }, fetchMock)).resolves.toMatchObject({
      locked: true,
    });
    await expect(deleteDrawing("d1", fetchMock)).resolves.toBeUndefined();
    await expect(clearDrawings("BTC-USD", fetchMock)).resolves.toEqual({ deleted: 2 });
  });

  it("bulk updates drawing visibility for a product", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok({ updated: 3, visible: false }))
      .mockResolvedValueOnce(ok({ updated: 3, visible: true }));

    await expect(setDrawingsVisibility("BTC-USD", false, fetchMock)).resolves.toEqual({
      updated: 3,
      visible: false,
    });
    await expect(setDrawingsVisibility("BTC-USD", true, fetchMock)).resolves.toEqual({
      updated: 3,
      visible: true,
    });

    expect(fetchMock.mock.calls).toEqual([
      [
        "/api/drawings?product_id=BTC-USD",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ visible: false }),
        }),
      ],
      [
        "/api/drawings?product_id=BTC-USD",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ visible: true }),
        }),
      ],
    ]);
  });

  it("throws MarketRequestError on API failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(envelope(422, { success: false, data: null, error: "bad", meta: null }));

    await expect(fetchDrawings("BTC-USD", null, undefined, fetchMock)).rejects.toBeInstanceOf(
      MarketRequestError,
    );
  });
});
