import { describe, expect, it } from "vitest";

import { formatPositionLabels } from "@/features/drawings/utils/positionLabels";
import { computePositionPlan } from "@/features/drawings/utils/positionMath";

const ACCOUNT = { accountSize: 10_000, risk: 1, riskMode: "percent", feeRatePct: 0 } as const;

describe("formatPositionLabels", () => {
  it("shows side, R:R, quantity and net P&L at each level", () => {
    const plan = computePositionPlan("long", { entry: 100, target: 120, stop: 90 }, ACCOUNT);

    expect(formatPositionLabels(plan)).toEqual({
      entry: "Long · R:R 2.00 · Qty 10",
      target: "Target 120.00 (+20.00%) · +200.00",
      stop: "Stop 90.00 (-10.00%) · -100.00",
    });
  });

  it("marks a quantity capped by the account and keeps small prices readable", () => {
    const plan = computePositionPlan(
      "short",
      { entry: 0.5, target: 0.4, stop: 0.55 },
      { accountSize: 100, risk: 50, riskMode: "percent", feeRatePct: 0 },
    );

    const labels = formatPositionLabels(plan);
    expect(labels.entry).toBe("Short · R:R 2.00 · Qty 200 · capped by account");
    expect(labels.target).toBe("Target 0.4 (-20.00%) · +20.00");
    expect(labels.stop).toBe("Stop 0.55 (+10.00%) · -10.00");
  });

  it("shows the problem and plain prices when the levels are inconsistent", () => {
    const plan = computePositionPlan("long", { entry: 100, target: 120, stop: 110 }, ACCOUNT);

    expect(formatPositionLabels(plan)).toEqual({
      entry: "Long · Stop must be below entry",
      target: "Target 120.00",
      stop: "Stop 110.00",
    });
  });

  it("omits quantity and P&L when the account cannot be sized", () => {
    const plan = computePositionPlan("long", { entry: 100, target: 130, stop: 90 }, { ...ACCOUNT, risk: 0 });

    expect(formatPositionLabels(plan)).toEqual({
      entry: "Long · R:R 3.00",
      target: "Target 130.00 (+30.00%)",
      stop: "Stop 90.00 (-10.00%)",
    });
  });
});
