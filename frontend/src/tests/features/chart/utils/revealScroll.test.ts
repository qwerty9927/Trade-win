import { describe, expect, it } from "vitest";

import { scrollLeftToReveal } from "@/features/chart/utils/revealScroll";

const view = { scrollLeft: 0, width: 160 };

describe("scrollLeftToReveal", () => {
  it("keeps the scroll position when the item is already fully visible", () => {
    expect(scrollLeftToReveal(view, { left: 40, width: 30 })).toBe(0);
  });

  it("scrolls right just enough to show an item cut off at the right edge", () => {
    expect(scrollLeftToReveal(view, { left: 150, width: 30 })).toBe(20);
  });

  it("scrolls left to show an item hidden past the left edge", () => {
    expect(scrollLeftToReveal({ scrollLeft: 50, width: 160 }, { left: 10, width: 30 })).toBe(10);
  });

  it("aligns to the item's start when it is wider than the view", () => {
    expect(scrollLeftToReveal(view, { left: 100, width: 200 })).toBe(100);
  });
});
