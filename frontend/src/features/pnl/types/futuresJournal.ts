/** Shapes of the backend's futures journal (`/futures-fills`, `/futures-position`). Decimals are strings. */

export type FillSide = "BUY" | "SELL";
export type FillType = "FILL" | "REVERSAL" | "CORRECTION";
export type PositionSide = "LONG" | "SHORT" | "FLAT";

/** One of your own futures fills as stored in the journal. */
export interface FuturesFill {
  readonly trade_id: string;
  readonly product_id: string;
  readonly side: FillSide;
  readonly price: string;
  readonly size: string;
  readonly commission: string;
  readonly leverage: number;
  readonly trade_time: string;
  readonly trade_type: FillType;
  readonly original_trade_id: string | null;
  readonly created_at: string;
  /** Planned exits (both or neither); display only, never part of the position maths. */
  readonly take_profit: string | null;
  readonly stop_loss: string | null;
  /** Whether the chart draws this fill's Long/Short box. */
  readonly show_on_chart: boolean;
}

/** Net one-way position of a product; `entry_price` is null when flat. */
export interface FuturesPosition {
  readonly product_id: string;
  readonly side: PositionSide;
  readonly size: string;
  readonly entry_price: string | null;
  readonly leverage: number | null;
  readonly realized_pnl: string;
  readonly fees_paid: string;
  readonly fill_count: number;
}

/** What the record form collects; turned into the backend payload by the API client. */
export interface FuturesFillInput {
  readonly productId: string;
  readonly side: FillSide;
  readonly price: number;
  readonly size: number;
  /** Commission paid, in the quote currency. */
  readonly fee: number;
  readonly leverage: number;
  readonly time: Date;
  /** Optional, as a pair: both numbers or both null. */
  readonly takeProfit: number | null;
  readonly stopLoss: number | null;
}

/** Edit of a fill's display settings (`PATCH /futures-fills/{trade_id}`). */
export interface FuturesFillChanges {
  readonly take_profit?: string;
  readonly stop_loss?: string;
  readonly clear_exit_levels?: boolean;
  readonly show_on_chart?: boolean;
}
