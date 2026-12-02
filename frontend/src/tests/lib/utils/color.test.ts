import { describe, expect, test } from "vitest";

import { withAlpha } from "@/lib/utils/color";

describe("withAlpha", () => {
  test("converts a six-digit hex colour to rgba", () => {
    expect(withAlpha("#26a69a", 0.35)).toBe("rgba(38, 166, 154, 0.35)");
  });

  test("returns non-hex colours unchanged", () => {
    expect(withAlpha("rgb(1, 2, 3)", 0.5)).toBe("rgb(1, 2, 3)");
  });
});
