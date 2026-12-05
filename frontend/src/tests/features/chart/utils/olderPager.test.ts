import { describe, expect, it, vi } from "vitest";

import { OlderPager } from "@/features/chart/utils/olderPager";
import type { ChartBar } from "@/lib/market/candles";

type PendingPage = {
  readonly end: number;
  readonly signal: AbortSignal;
  readonly resolve: () => void;
  readonly reject: (error: unknown) => void;
};

const bar = (time: number): ChartBar => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 });
const HISTORY = [bar(600), bar(660)];
const MAX_BARS = 100;

/** A fetcher whose pages hold the 3 one-minute bars ending at `end`, resolved on demand. */
function pagedFetcher() {
  const calls: PendingPage[] = [];
  const fetchPage = vi.fn(
    (end: number, signal: AbortSignal) =>
      new Promise<readonly ChartBar[]>((resolve, reject) => {
        const top = Math.floor(end / 60) * 60;
        const page = [bar(top - 120), bar(top - 60), bar(top)];
        calls.push({ end, signal, resolve: () => resolve(page), reject });
      }),
  );
  return { fetchPage, calls };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("OlderPager", () => {
  it("requests the page before the bars it just loaded, never the same page twice", async () => {
    const { fetchPage, calls } = pagedFetcher();
    const onChange = vi.fn();
    const pager = new OlderPager(HISTORY, fetchPage, onChange, MAX_BARS);

    pager.loadOlder();
    calls[0].resolve();
    await flush();
    pager.loadOlder();

    expect(calls.map((call) => call.end)).toEqual([599, 419]);
    expect(onChange).toHaveBeenLastCalledWith([bar(420), bar(480), bar(540)]);
  });

  it("keeps only the newest bars that fit under the cap, then stops", async () => {
    const { fetchPage, calls } = pagedFetcher();
    const onChange = vi.fn();
    const pager = new OlderPager(HISTORY, fetchPage, onChange, 4);

    pager.loadOlder();
    calls[0].resolve();
    await flush();
    pager.loadOlder();

    expect(onChange).toHaveBeenCalledWith([bar(480), bar(540)]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("sends one request at a time", () => {
    const { fetchPage } = pagedFetcher();
    const pager = new OlderPager(HISTORY, fetchPage, vi.fn(), MAX_BARS);

    pager.loadOlder();
    pager.loadOlder();

    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("stops paging after a failed request", async () => {
    const { fetchPage, calls } = pagedFetcher();
    const pager = new OlderPager(HISTORY, fetchPage, vi.fn(), MAX_BARS);

    pager.loadOlder();
    calls[0].reject(new Error("offline"));
    await flush();
    pager.loadOlder();

    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("aborts the pending request and ignores its result once disposed", async () => {
    const { fetchPage, calls } = pagedFetcher();
    const onChange = vi.fn();
    const pager = new OlderPager(HISTORY, fetchPage, onChange, MAX_BARS);

    pager.loadOlder();
    pager.dispose();
    calls[0].resolve();
    await flush();
    pager.loadOlder();

    expect(calls[0].signal.aborted).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });
});
