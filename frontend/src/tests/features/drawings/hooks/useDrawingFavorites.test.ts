import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  readFavoritesSnapshot,
  subscribeFavorites,
  writeFavorites,
} from "@/features/drawings/hooks/useDrawingFavorites";

const KEY = "tradewin:drawing-favorites";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
  };
}

describe("drawing favorites store", () => {
  let storage: ReturnType<typeof fakeStorage>;

  beforeEach(() => {
    storage = fakeStorage();
    vi.stubGlobal("window", { localStorage: storage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("is empty when nothing is stored", () => {
    expect(readFavoritesSnapshot()).toEqual([]);
  });

  test("keeps only known tool ids from the stored list", () => {
    storage.setItem(KEY, JSON.stringify(["trendline", "pitchfork", 42, "cursor_cross"]));
    expect(readFavoritesSnapshot()).toEqual(["trendline", "cursor_cross"]);
  });

  test("returns the same array while the stored value is unchanged", () => {
    storage.setItem(KEY, JSON.stringify(["ray"]));
    const first = readFavoritesSnapshot();
    expect(readFavoritesSnapshot()).toBe(first);
  });

  test("treats non-array JSON and invalid JSON as empty", () => {
    storage.setItem(KEY, JSON.stringify({ tool: "ray" }));
    expect(readFavoritesSnapshot()).toEqual([]);
    storage.setItem(KEY, "{not json");
    expect(readFavoritesSnapshot()).toEqual([]);
  });

  test("is empty during server rendering", () => {
    vi.unstubAllGlobals();
    expect(readFavoritesSnapshot()).toEqual([]);
  });

  test("writes the list and notifies subscribers until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeFavorites(listener);

    writeFavorites(["arrow", "text"]);
    expect(storage.setItem).toHaveBeenCalledWith(KEY, JSON.stringify(["arrow", "text"]));
    expect(readFavoritesSnapshot()).toEqual(["arrow", "text"]);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    writeFavorites([]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("still notifies subscribers when storage rejects the write", () => {
    storage.setItem.mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const listener = vi.fn();
    const unsubscribe = subscribeFavorites(listener);
    writeFavorites(["ray"]);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
