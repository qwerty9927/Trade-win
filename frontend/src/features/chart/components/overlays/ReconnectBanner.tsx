type Props = {
  /** "15:22 UTC" (in the chart's time zone) of the last candle shown, if any. */
  readonly lastCandleAt: string | null;
  readonly retryIn: number | null;
  readonly onRetryNow: () => void;
};

/** Toast over the chart while the live feed is interrupted (Figma frame 06). */
export function ReconnectBanner({ lastCandleAt, retryIn, onRetryNow }: Props) {
  const parts = [
    lastCandleAt && `Showing the last candle from ${lastCandleAt}`,
    retryIn !== null && `reconnecting in ${retryIn}s`,
  ].filter(Boolean);
  return (
    <div
      role="alert"
      className="absolute bottom-4 left-4 z-20 flex items-center gap-3 rounded-[10px] bg-surface px-3 py-2 text-xs shadow-lg ring-1 ring-line"
    >
      <span aria-hidden className="size-1.5 rounded-full bg-accent" />
      <p className="text-subtle">
        <b className="font-semibold text-foreground">Live feed interrupted</b>
        {parts.length > 0 && ` · ${parts.join(" · ")}`}
      </p>
      <button
        type="button"
        onClick={onRetryNow}
        className="rounded px-2 py-0.5 font-semibold text-accent hover:bg-surface-2"
      >
        Retry now
      </button>
    </div>
  );
}
