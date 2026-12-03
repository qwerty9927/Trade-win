import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  readPositionAccountSnapshot,
  subscribePositionAccount,
  writePositionAccount,
} from "@/features/drawings/hooks/usePositionAccount";
import { DEFAULT_POSITION_ACCOUNT } from "@/features/drawings/utils/positionMath";

const KEY = "tradewin:position-account";

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
  };
}

describe("position account store", () => {
  let storage: ReturnType<typeof fakeStorage>;

  beforeEach(() => {
    storage = fakeStorage();
    vi.stubGlobal("window", { localStorage: storage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("uses the defaults when nothing or invalid JSON is stored", () => {
    expect(readPositionAccountSnapshot()).toEqual(DEFAULT_POSITION_ACCOUNT);
    storage.setItem(KEY, "{not json");
    expect(readPositionAccountSnapshot()).toEqual(DEFAULT_POSITION_ACCOUNT);
  });

  test("validates stored fields and keeps the same object while storage is unchanged", () => {
    storage.setItem(
      KEY,
      JSON.stringify({ accountSize: 2_500, risk: 40, riskMode: "amount", feeRatePct: 0.6 }),
    );

    const first = readPositionAccountSnapshot();
    expect(first).toEqual({ accountSize: 2_500, risk: 40, riskMode: "amount", feeRatePct: 0.6 });
    expect(readPositionAccountSnapshot()).toBe(first);
  });

  test("uses the defaults during server rendering", () => {
    vi.unstubAllGlobals();
    expect(readPositionAccountSnapshot()).toEqual(DEFAULT_POSITION_ACCOUNT);
  });

  test("writes the account and notifies subscribers until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribePositionAccount(listener);
    const next = { ...DEFAULT_POSITION_ACCOUNT, accountSize: 7_000 };

    writePositionAccount(next);
    expect(storage.setItem).toHaveBeenCalledWith(KEY, JSON.stringify(next));
    expect(readPositionAccountSnapshot()).toEqual(next);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    writePositionAccount(DEFAULT_POSITION_ACCOUNT);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
