"use client";

import { FillHistory } from "@/features/pnl/components/FillHistory";
import { PositionSummary } from "@/features/pnl/components/PositionSummary";
import { RecordFillForm } from "@/features/pnl/components/RecordFillForm";
import type { FuturesPositionStore } from "@/features/pnl/hooks/useFuturesPosition";
import { livePositionPnl } from "@/features/pnl/utils/livePosition";

type Props = {
  readonly store: FuturesPositionStore;
  readonly base: string | undefined;
  readonly quote: string | undefined;
  readonly lastPrice: number | null;
  readonly maintenanceRatePct: number;
  readonly defaultLeverage: number;
  readonly price: (value: number | string) => string;
};

/** Your recorded USDⓈ-M futures position on this symbol, priced live, and the form to add fills. */
export function MyFuturesPosition({
  store,
  base,
  quote,
  lastPrice,
  maintenanceRatePct,
  defaultLeverage,
  price,
}: Props) {
  const live = store.position ? livePositionPnl(store.position, lastPrice, maintenanceRatePct) : null;

  return (
    <section aria-label="My futures position" className="grid gap-3 border-t border-line pt-3">
      <h2 className="text-sm font-semibold">My futures position</h2>
      {store.error && (
        <p role="alert" className="flex items-start justify-between gap-2 rounded bg-down-soft p-2 text-down-text">
          <span>{store.error}</span>
          <button type="button" onClick={store.clearError} className="text-[11px] underline">
            Dismiss
          </button>
        </p>
      )}
      {store.loading ? (
        <p className="text-muted">Loading your position…</p>
      ) : (
        store.position && <PositionSummary position={store.position} live={live} base={base} price={price} />
      )}
      <RecordFillForm
        base={base}
        quote={quote}
        lastPrice={lastPrice}
        defaultLeverage={defaultLeverage}
        saving={store.saving}
        onRecord={store.record}
      />
      <FillHistory
        fills={store.fills}
        base={base}
        saving={store.saving}
        price={price}
        onReverse={store.reverse}
        onUpdate={store.update}
      />
    </section>
  );
}
