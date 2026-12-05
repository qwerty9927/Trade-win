"use client";

import { MyFuturesPosition } from "@/features/pnl/components/MyFuturesPosition";
import type { FuturesPositionStore } from "@/features/pnl/hooks/useFuturesPosition";
import { formatPrice } from "@/lib/utils/format";

type Props = {
  readonly symbol: string;
  readonly priceIncrement: string | undefined;
  readonly lastPrice: number | null;
  /** Your recorded futures fills and net position on this symbol. */
  readonly futuresPosition: FuturesPositionStore;
};

/** Binance BTCUSDT's first bracket: 0.4% maintenance margin rate. */
const MAINTENANCE_RATE_PCT = 0.4;
const DEFAULT_LEVERAGE = 10;

/** The P&L tab: your recorded USDⓈ-M futures position on the current symbol and its fills. */
export function PnlPanel({ symbol, priceIncrement, lastPrice, futuresPosition }: Props) {
  const [base, quote] = symbol.split("-");
  const price = (value: number | string) => formatPrice(value, priceIncrement);

  return (
    <section aria-label="My futures position" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">My futures position</h2>
        <span className="text-[11px] text-muted">{symbol}</span>
      </div>

      <MyFuturesPosition
        store={futuresPosition}
        base={base}
        quote={quote}
        lastPrice={lastPrice}
        maintenanceRatePct={MAINTENANCE_RATE_PCT}
        defaultLeverage={DEFAULT_LEVERAGE}
        price={price}
      />

      <p className="mt-auto text-[10px] text-muted">
        Estimate only: last price stands in for Binance&apos;s mark price; isolated margin, one bracket. Not investment
        advice.
      </p>
    </section>
  );
}
