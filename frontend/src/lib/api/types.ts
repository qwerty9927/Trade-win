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
  | "info_line"
  | "extended_line"
  | "trend_angle"
  | "horizontal_line"
  | "horizontal_ray"
  | "vertical_line"
  | "crossline"
  | "parallel_channel"
  | "regression_trend"
  | "flat_top_bottom"
  | "disjoint_channel"
  | "pitchfork"
  | "schiff_pitchfork"
  | "modified_schiff_pitchfork"
  | "inside_pitchfork"
  | "fib_retracement"
  | "trend_based_fib_extension"
  | "fib_channel"
  | "fib_time_zone"
  | "fib_speed_resistance_fan"
  | "trend_based_fib_time"
  | "fib_circles"
  | "fib_spiral"
  | "fib_speed_resistance_arcs"
  | "fib_wedge"
  | "pitchfan"
  | "gann_box"
  | "gann_square_fixed"
  | "gann_square"
  | "gann_fan"
  | "xabcd_pattern"
  | "cypher_pattern"
  | "head_and_shoulders"
  | "abcd_pattern"
  | "triangle_pattern"
  | "three_drives_pattern"
  | "elliott_impulse_wave"
  | "elliott_correction_wave"
  | "elliott_triangle_wave"
  | "elliott_double_combo_wave"
  | "elliott_triple_combo_wave"
  | "cyclic_lines"
  | "time_cycles"
  | "sine_line"
  | "long_position"
  | "short_position"
  | "position_forecast"
  | "bars_pattern"
  | "ghost_feed"
  | "sector"
  | "anchored_vwap"
  | "fixed_range_volume_profile"
  | "anchored_volume_profile"
  | "price_range"
  | "date_range"
  | "date_and_price_range"
  | "brush"
  | "highlighter"
  | "arrow_marker"
  | "arrow"
  | "arrow_mark_up"
  | "arrow_mark_down"
  | "rectangle"
  | "rotated_rectangle"
  | "path"
  | "circle"
  | "ellipse"
  | "polyline"
  | "triangle"
  | "arc"
  | "curve"
  | "double_curve"
  | "text"
  | "note"
  | "price_note"
  | "pin"
  | "table"
  | "callout"
  | "comment"
  | "price_label"
  | "signpost"
  | "flag_mark"
  | "image"
  | "post"
  | "idea";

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
