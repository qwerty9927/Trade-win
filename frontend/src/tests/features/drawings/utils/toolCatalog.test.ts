import { describe, expect, it } from "vitest";

import {
  GROUP_1_SLOTS,
  allDrawableTools,
  allGroup1Tools,
  getToolDefinition,
  isCursorTool,
  matchToolShortcut,
} from "@/features/drawings/utils/toolCatalog";

describe("Group 1 tool catalog", () => {
  it("defines 6 core slots with 30 unique tools (4 cursors + 26 drawable tools)", () => {
    expect(GROUP_1_SLOTS).toHaveLength(6);
    expect(allGroup1Tools()).toHaveLength(30);
    expect(allDrawableTools()).toHaveLength(26);
  });

  it("identifies cursor vs drawable tools without colliding on arrow", () => {
    expect(isCursorTool("cursor_cross")).toBe(true);
    expect(isCursorTool("cursor_arrow")).toBe(true);
    expect(isCursorTool("cursor_eraser")).toBe(true);
    expect(isCursorTool("arrow")).toBe(false);
    expect(isCursorTool("trendline")).toBe(false);
    expect(getToolDefinition("fib_retracement").shortcut).toBe("⌥ F");
    expect(getToolDefinition("rectangle").shortcut).toBe("⌥ ⇧ R");
  });

  it("matches Alt/Option keyboard shortcuts cleanly", () => {
    expect(
      matchToolShortcut({
        altKey: true,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
        code: "KeyT",
      }),
    ).toBe("trendline");
    expect(
      matchToolShortcut({
        altKey: true,
        metaKey: false,
        ctrlKey: false,
        shiftKey: true,
        code: "KeyR",
      }),
    ).toBe("rectangle");
    expect(
      matchToolShortcut({
        altKey: false,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
        code: "KeyT",
      }),
    ).toBeNull();
  });
});
