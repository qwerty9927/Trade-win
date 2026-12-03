import { describe, expect, it } from "vitest";

import {
  DEFAULT_POSITION_ACCOUNT,
  type PositionAccount,
  computePositionPlan,
  parsePositionAccount,
  plannedPositionOf,
  resolvePositionLevels,
} from "@/features/drawings/utils/positionMath";

const ACCOUNT: PositionAccount = {
  accountSize: 10_000,
  risk: 1,
  riskMode: "percent",
  feeRatePct: 0,
};

describe("resolvePositionLevels", () => {
  it("reads entry, target and stop from three anchors", () => {
    expect(resolvePositionLevels("long", [100, 120, 90])).toEqual({
      entry: 100,
      target: 120,
      stop: 90,
    });
  });

  it("derives a half-distance stop for legacy two-anchor drawings", () => {
    expect(resolvePositionLevels("long", [100, 120])).toEqual({ entry: 100, target: 120, stop: 90 });
    expect(resolvePositionLevels("short", [100, 120])).toEqual({ entry: 100, target: 80, stop: 110 });
  });

  it("returns null without at least two prices", () => {
    expect(resolvePositionLevels("long", [100])).toBeNull();
  });
});

describe("plannedPositionOf", () => {
  it("reads side and levels from a position drawing and ignores other tools", () => {
    const anchors = [
      { time: 1, price: "100" },
      { time: 2, price: "80" },
      { time: 3, price: "110" },
    ];

    expect(plannedPositionOf({ tool: "short_position", anchors })).toEqual({
      side: "short",
      entry: 100,
      target: 80,
      stop: 110,
    });
    expect(plannedPositionOf({ tool: "trendline", anchors })).toBeNull();
    expect(plannedPositionOf({ tool: "long_position", anchors: anchors.slice(0, 1) })).toBeNull();
  });
});

describe("computePositionPlan", () => {
  it("sizes a long by risk and reports R:R, percentages, P&L and balances", () => {
    const plan = computePositionPlan("long", { entry: 100, target: 120, stop: 90 }, ACCOUNT);

    expect(plan.problem).toBeNull();
    expect(plan.rrRatio).toBeCloseTo(2);
    expect(plan.targetPct).toBeCloseTo(20);
    expect(plan.stopPct).toBeCloseTo(-10);
    expect(plan.sizing).not.toBeNull();
    const sizing = plan.sizing!;
    expect(sizing.riskAmount).toBeCloseTo(100);
    expect(sizing.qty).toBeCloseTo(10);
    expect(sizing.notional).toBeCloseTo(1_000);
    expect(sizing.profitAtTarget).toBeCloseTo(200);
    expect(sizing.lossAtStop).toBeCloseTo(100);
    expect(sizing.balanceAtTarget).toBeCloseTo(10_200);
    expect(sizing.balanceAtStop).toBeCloseTo(9_900);
    expect(sizing.cappedByAccount).toBe(false);
  });

  it("includes fees so the net loss at the stop equals the planned risk", () => {
    const plan = computePositionPlan(
      "long",
      { entry: 100, target: 120, stop: 90 },
      { ...ACCOUNT, feeRatePct: 0.1 },
    );
    const sizing = plan.sizing!;

    expect(sizing.qty).toBeCloseTo(100 / 10.19, 6);
    expect(sizing.lossAtStop).toBeCloseTo(100, 6);
    expect(sizing.feesAtTarget).toBeCloseTo(0.001 * sizing.qty * 220, 6);
    expect(sizing.profitAtTarget).toBeCloseTo(20 * sizing.qty - sizing.feesAtTarget, 6);
  });

  it("caps quantity at what the account can buy", () => {
    const plan = computePositionPlan(
      "long",
      { entry: 100, target: 120, stop: 90 },
      { accountSize: 1_000, risk: 50, riskMode: "percent", feeRatePct: 0 },
    );

    expect(plan.sizing!.qty).toBeCloseTo(10);
    expect(plan.sizing!.cappedByAccount).toBe(true);
    expect(plan.sizing!.lossAtStop).toBeCloseTo(100);
  });

  it("sizes a short with an absolute risk amount", () => {
    const plan = computePositionPlan(
      "short",
      { entry: 100, target: 80, stop: 105 },
      { accountSize: 10_000, risk: 50, riskMode: "amount", feeRatePct: 0 },
    );

    expect(plan.rrRatio).toBeCloseTo(4);
    expect(plan.targetPct).toBeCloseTo(-20);
    expect(plan.stopPct).toBeCloseTo(5);
    expect(plan.sizing!.qty).toBeCloseTo(10);
    expect(plan.sizing!.profitAtTarget).toBeCloseTo(200);
    expect(plan.sizing!.lossAtStop).toBeCloseTo(50);
  });

  it("flags levels on the wrong side of entry and skips sizing", () => {
    const long = computePositionPlan("long", { entry: 100, target: 120, stop: 110 }, ACCOUNT);
    const short = computePositionPlan("short", { entry: 100, target: 120, stop: 110 }, ACCOUNT);

    expect(long.problem).toBe("Stop must be below entry");
    expect(long.sizing).toBeNull();
    expect(short.problem).toBe("Target must be below entry");
    expect(short.sizing).toBeNull();
  });

  it("keeps R:R but skips sizing when the account has no risk budget", () => {
    const plan = computePositionPlan(
      "long",
      { entry: 100, target: 120, stop: 90 },
      { ...ACCOUNT, risk: 0 },
    );

    expect(plan.problem).toBeNull();
    expect(plan.rrRatio).toBeCloseTo(2);
    expect(plan.sizing).toBeNull();
  });
});

describe("parsePositionAccount", () => {
  it("keeps valid fields and falls back per field otherwise", () => {
    expect(parsePositionAccount(null)).toEqual(DEFAULT_POSITION_ACCOUNT);
    expect(
      parsePositionAccount({ accountSize: 5_000, risk: -2, riskMode: "bogus", feeRatePct: 0.4 }),
    ).toEqual({
      ...DEFAULT_POSITION_ACCOUNT,
      accountSize: 5_000,
      feeRatePct: 0.4,
    });
    expect(
      parsePositionAccount({ accountSize: 2_000, risk: 25, riskMode: "amount", feeRatePct: 0 }),
    ).toEqual({ accountSize: 2_000, risk: 25, riskMode: "amount", feeRatePct: 0 });
  });

  it("rejects a percentage risk above 100 and a fee rate of 100% or more", () => {
    const parsed = parsePositionAccount({ risk: 150, riskMode: "percent", feeRatePct: 100 });

    expect(parsed.risk).toBe(DEFAULT_POSITION_ACCOUNT.risk);
    expect(parsed.feeRatePct).toBe(DEFAULT_POSITION_ACCOUNT.feeRatePct);
  });
});
