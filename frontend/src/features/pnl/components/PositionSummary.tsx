"use client";

import { Row } from "@/features/pnl/components/PanelControls";
import type { FuturesPosition } from "@/features/pnl/types/futuresJournal";
import type { LivePositionPnl } from "@/features/pnl/utils/livePosition";
import { formatChange, formatPercent, formatPrice } from "@/lib/utils/format";

type Props = {
  readonly position: FuturesPosition;
  readonly live: LivePositionPnl | null;
  readonly base: string | undefined;
  readonly price: (value: number | string) => string;
};

/** Net position from your recorded fills, with unrealized P&L at the live price. */
export function PositionSummary({ position, live, base, price }: Props) {
  const realizedTone = Number(position.realized_pnl) >= 0 ? "text-up-text" : "text-down-text";

  if (position.side === "FLAT") {
    return (
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1">
        <dt className="col-span-2 text-muted">No open position.</dt>
        {position.fill_count > 0 && (
          <Row label="Realized P&L" value={formatChange(position.realized_pnl)} tone={realizedTone} />
        )}
      </dl>
    );
  }

  const tone = live === null ? "text-muted" : live.unrealized >= 0 ? "text-up-text" : "text-down-text";
  return (
    <div aria-live="polite" className="grid gap-2">
      <p className="flex items-baseline justify-between">
        <span className="text-subtle">Unrealized P&amp;L</span>
        <span className={`font-mono text-lg font-semibold tabular-nums ${tone}`}>
          {live === null ? "—" : formatChange(live.unrealized)}{" "}
          {live !== null && <span className="text-xs">({formatPercent(live.roePct)})</span>}
        </span>
      </p>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1">
        <Row
          label="Position"
          value={`${position.side === "LONG" ? "Long" : "Short"} ${position.size} ${base ?? ""} · ${position.leverage}×`}
          tone={position.side === "LONG" ? "text-up-text" : "text-down-text"}
        />
        <Row label="Entry price" value={position.entry_price === null ? "—" : price(position.entry_price)} />
        <Row label="Liq. price" value={live?.liquidation == null ? "—" : price(live.liquidation)} />
        <Row label="Margin" value={live === null ? "—" : formatPrice(live.initialMargin)} />
        <Row label="Realized P&L" value={formatChange(position.realized_pnl)} tone={realizedTone} />
        <Row label="Fees paid" value={formatPrice(position.fees_paid)} />
      </dl>
    </div>
  );
}
