import { olderPageEnd, withOlderPage } from "@/features/chart/utils/olderBars";
import type { ChartBar } from "@/lib/market/candles";

/** Fetches the page of bars ending at `end` (Unix seconds), oldest first. */
export type FetchOlderPage = (end: number, signal: AbortSignal) => Promise<readonly ChartBar[]>;

/**
 * Scroll-back paging for one loaded history. The bars it has loaded are updated as soon as a
 * page arrives, so the next `loadOlder` asks for the page before them even if the UI has not
 * re-rendered yet. One request runs at a time; a failure or the market's start ends paging.
 */
export class OlderPager {
  private bars: readonly ChartBar[] = [];
  private done = false;
  private pending: AbortController | null = null;

  constructor(
    private readonly history: readonly ChartBar[],
    private readonly fetchPage: FetchOlderPage,
    private readonly onChange: (bars: readonly ChartBar[]) => void,
    private readonly maxBars: number,
  ) {}

  loadOlder(): void {
    if (this.pending || this.done) return;
    const end = olderPageEnd(this.history, this.bars, this.maxBars);
    if (end === null) {
      this.done = true;
      return;
    }
    const controller = new AbortController();
    this.pending = controller;
    this.fetchPage(end, controller.signal).then(
      (page) => this.settle(controller, () => this.prepend(page, end + 1)),
      () => this.settle(controller, () => (this.done = true)),
    );
  }

  /** Abandons the history: aborts the pending request and stops paging. */
  dispose(): void {
    this.pending?.abort();
    this.pending = null;
    this.done = true;
  }

  private settle(controller: AbortController, apply: () => void): void {
    if (this.pending !== controller) return;
    this.pending = null;
    apply();
  }

  private prepend(page: readonly ChartBar[], before: number): void {
    const result = withOlderPage(this.bars, page, before);
    const room = this.maxBars - this.history.length;
    const capped = result.bars.length > room;
    this.done = result.done || capped;
    if (result.bars === this.bars) return;
    this.bars = capped ? result.bars.slice(-room) : result.bars;
    this.onChange(this.bars);
  }
}
