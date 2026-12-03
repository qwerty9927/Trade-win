import { describe, expect, it } from "vitest";

import { nextRadioIndex } from "@/features/chart/utils/radioKeys";

describe("nextRadioIndex", () => {
  it("moves forward with ArrowRight and ArrowDown", () => {
    expect(nextRadioIndex(1, 6, "ArrowRight")).toBe(2);
    expect(nextRadioIndex(1, 6, "ArrowDown")).toBe(2);
  });

  it("moves backward with ArrowLeft and ArrowUp", () => {
    expect(nextRadioIndex(3, 6, "ArrowLeft")).toBe(2);
    expect(nextRadioIndex(3, 6, "ArrowUp")).toBe(2);
  });

  it("wraps around at both ends", () => {
    expect(nextRadioIndex(5, 6, "ArrowRight")).toBe(0);
    expect(nextRadioIndex(0, 6, "ArrowLeft")).toBe(5);
  });

  it("jumps to the ends with Home and End", () => {
    expect(nextRadioIndex(3, 6, "Home")).toBe(0);
    expect(nextRadioIndex(3, 6, "End")).toBe(5);
  });

  it("returns null for keys the radio group does not handle", () => {
    expect(nextRadioIndex(2, 6, "Enter")).toBeNull();
    expect(nextRadioIndex(2, 6, "a")).toBeNull();
  });

  it("returns null when the group is empty", () => {
    expect(nextRadioIndex(0, 0, "ArrowRight")).toBeNull();
  });
});
