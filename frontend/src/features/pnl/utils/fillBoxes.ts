import type { ChartDrawing, PositionAccount } from "@/features/drawings";
import type { FuturesFill } from "@/features/pnl/types/futuresJournal";
import { visibleFills } from "@/features/pnl/utils/fillHistory";

/** A read-only Long/Short box for one fill, sized at the fill's own quantity. */
export interface FillBox {
  readonly drawing: ChartDrawing;
  readonly account: PositionAccount;
}

/** How many bars wide a fill's box is, from its fill time. */
export const FILL_BOX_BARS = 20;

const LONG_COLOR = "#0f9d84";
const SHORT_COLOR = "#d93a40";
/** Large enough that the box is never "capped by account". */
const UNCAPPED_ACCOUNT = Number.MAX_SAFE_INTEGER;
const MILLIS = 1000;

/** Boxes for fills shown on the chart that have a take profit and stop loss. */
export function fillBoxes(fills: readonly FuturesFill[], intervalSecs: number): FillBox[] {
  return visibleFills(fills).flatMap((fill) => {
    const box = fillBox(fill, intervalSecs);
    return box ? [box] : [];
  });
}

function fillBox(fill: FuturesFill, intervalSecs: number): FillBox | null {
  if (!fill.show_on_chart || fill.take_profit === null || fill.stop_loss === null) return null;
  const start = Math.floor(Date.parse(fill.trade_time) / MILLIS);
  if (!Number.isFinite(start)) return null;
  const end = start + FILL_BOX_BARS * intervalSecs;
  const long = fill.side === "BUY";
  return {
    drawing: {
      id: `fill:${fill.trade_id}`,
      product_id: fill.product_id,
      interval: null,
      tool: long ? "long_position" : "short_position",
      anchors: [
        { time: start, price: fill.price },
        { time: end, price: fill.take_profit },
        { time: end, price: fill.stop_loss },
      ],
      style: { color: long ? LONG_COLOR : SHORT_COLOR, line_width: 2, line_style: "solid", fill_color: null, fill_opacity: null },
      label: null,
      locked: true,
      visible: true,
      created_at: fill.created_at,
      updated_at: fill.created_at,
    },
    account: sizedAt(fill),
  };
}

/** With no fee, the box sizes risk ÷ |entry − stop|, so risk = size × that distance gives the fill's size. */
function sizedAt(fill: FuturesFill): PositionAccount {
  const risk = Number(fill.size) * Math.abs(Number(fill.price) - Number(fill.stop_loss));
  return { accountSize: UNCAPPED_ACCOUNT, risk, riskMode: "amount", feeRatePct: 0 };
}
