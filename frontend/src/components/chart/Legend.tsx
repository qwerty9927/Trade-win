import { type ChartBar, isUpBar } from "@/lib/market/candles";
import { formatPrice } from "@/lib/market/format";
import { type Interval, intervalLabel } from "@/lib/market/intervals";

type Props = {
  readonly title: string;
  readonly interval: Interval;
  readonly bar: ChartBar | null;
  readonly priceIncrement: string;
};

const FIELDS = [
  ["O", "open"],
  ["H", "high"],
  ["L", "low"],
  ["C", "close"],
] as const;

/** OHLC overlay in the chart's top-left: hovered bar, or the latest bar. */
export function Legend({ title, interval, bar, priceIncrement }: Props) {
  const tone = bar && isUpBar(bar) ? "text-up-text" : "text-down-text";
  return (
    <div className="pointer-events-none absolute top-2 left-3 z-10 text-xs">
      <p>
        <span className="font-semibold">{title}</span>
        <span className="text-muted"> · {intervalLabel(interval)} · Coinbase</span>
      </p>
      {bar && (
        <p className="mt-0.5 flex gap-2 font-mono text-[11px] tabular-nums">
          {FIELDS.map(([label, field]) => (
            <span key={field}>
              <span className="text-muted">{label} </span>
              <span className={tone}>{formatPrice(bar[field], priceIncrement)}</span>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
