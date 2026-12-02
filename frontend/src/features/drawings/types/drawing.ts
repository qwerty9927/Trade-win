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
