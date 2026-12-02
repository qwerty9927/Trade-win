/** Mirrors backend app/schemas/common.py ApiResponse. */
export interface PageMeta {
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

export interface ApiResponse<T> {
  readonly success: boolean;
  readonly data: T | null;
  readonly error: string | null;
  readonly meta: PageMeta | null;
}

export interface HealthStatus {
  readonly status: "ok" | "degraded";
  readonly database: "up" | "down";
}

/** Mirrors backend `MarketRead`. Decimals arrive as strings to keep precision. */
export interface Market {
  readonly id: string;
  readonly base: string;
  readonly quote: string;
  readonly base_name: string;
  readonly quote_name: string;
  readonly description: string;
  readonly price_increment: string;
}

/** Mirrors backend `CandleRead`; `time` is the bucket start in Unix seconds. */
export interface Candle {
  readonly time: number;
  readonly open: string;
  readonly high: string;
  readonly low: string;
  readonly close: string;
  readonly volume: string;
}

/** Mirrors backend `MarketStatsRead` (rolling 24h). */
export interface MarketStats {
  readonly open: string;
  readonly high: string;
  readonly low: string;
  readonly last: string;
  readonly volume: string;
  readonly change: string;
  readonly change_percent: string;
}

export interface Watchlist {
  readonly id: string;
  readonly name: string;
  readonly symbols: readonly string[];
  readonly created_at: string;
  readonly updated_at: string;
}

export type DrawingLineStyle = "solid" | "dashed" | "dotted";

export type DrawingToolId =
  | "trendline"
  | "ray"
  | "extended_line"
  | "horizontal_line"
  | "horizontal_ray"
  | "vertical_line"
  | "parallel_channel"
  | "fib_retracement"
  | "trend_based_fib_extension"
  | "long_position"
  | "short_position"
  | "anchored_vwap"
  | "price_range"
  | "date_range"
  | "date_and_price_range"
  | "brush"
  | "highlighter"
  | "arrow"
  | "arrow_mark_up"
  | "arrow_mark_down"
  | "rectangle"
  | "circle"
  | "triangle"
  | "text"
  | "callout"
  | "price_label";

export interface DrawingAnchor {
  readonly time: number;
  readonly price: string;
}

export interface DrawingStyle {
  readonly color: string;
  readonly line_width: number;
  readonly line_style: DrawingLineStyle;
  readonly fill_color: string | null;
  readonly fill_opacity: number | null;
}

export interface ChartDrawing {
  readonly id: string;
  readonly product_id: string;
  readonly interval: string | null;
  readonly tool: DrawingToolId;
  readonly anchors: readonly DrawingAnchor[];
  readonly style: DrawingStyle;
  readonly label: string | null;
  readonly locked: boolean;
  readonly visible: boolean;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface CreateDrawingPayload {
  readonly product_id: string;
  readonly interval?: string | null;
  readonly tool: DrawingToolId;
  readonly anchors: readonly DrawingAnchor[];
  readonly style?: DrawingStyle;
  readonly label?: string | null;
  readonly locked?: boolean;
  readonly visible?: boolean;
}

export interface UpdateDrawingPayload {
  readonly anchors?: readonly DrawingAnchor[];
  readonly style?: DrawingStyle;
  readonly label?: string | null;
  readonly clear_label?: boolean;
  readonly locked?: boolean;
  readonly visible?: boolean;
}
