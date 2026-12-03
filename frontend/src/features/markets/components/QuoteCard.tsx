import { memo } from "react";

import { ChangeBadge } from "@/components/ui/ChangeBadge";
import { formatChange, formatPrice, formatVolume } from "@/lib/utils/format";
import type { Market, MarketStats } from "@/types/market";

type Props = {
  readonly symbol: string;
  readonly market: Market | undefined;
  readonly stats: MarketStats | null;
};

/** Position of `last` within the 24h low–high range, as a 0–100 percentage. */
function rangePosition({ low, high, last }: MarketStats): number {
  const span = Number(high) - Number(low);
  if (!(span > 0)) return 50;
  return Math.min(100, Math.max(0, ((Number(last) - Number(low)) / span) * 100));
}

/** Symbol details: big last price, 24h change, 24h range and volume. */
export const QuoteCard = memo(function QuoteCard({ symbol, market, stats }: Props) {
  const increment = market?.price_increment;
  const [base, quote] = symbol.split("-");
  return (
    <section aria-label="Symbol details" className="border-t border-line p-3">
      <h2 className="text-sm font-semibold">{market?.description ?? symbol}</h2>
      <p className="text-[11px] text-muted">{symbol} · Coinbase · Spot</p>
      {stats ? (
        <>
          <p className="mt-3 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tabular-nums">
              {formatPrice(stats.last, increment)}
            </span>
            <span className="text-xs text-muted">{quote}</span>
          </p>
          <div className="mt-1">
            <ChangeBadge percent={stats.change_percent} change={formatChange(stats.change, increment)} />
          </div>
          <p className="mt-4 text-[10px] tracking-wider text-muted uppercase">24h range</p>
          <div className="relative mt-1.5 h-1 rounded bg-surface-2">
            <span
              className="absolute -top-1 h-3 w-0.5 rounded bg-foreground"
              style={{ left: `${rangePosition(stats)}%` }}
            />
          </div>
          <p className="mt-1 flex justify-between font-mono text-[11px] text-muted tabular-nums">
            <span>{formatPrice(stats.low, increment)}</span>
            <span>{formatPrice(stats.high, increment)}</span>
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <dt className="text-muted">Volume 24h</dt>
              <dd className="font-mono tabular-nums">
                {formatVolume(stats.volume)} {base}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Trades stored</dt>
              <dd className="font-mono text-muted">—</dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="mt-3 text-xs text-muted">24h statistics unavailable.</p>
      )}
    </section>
  );
});
