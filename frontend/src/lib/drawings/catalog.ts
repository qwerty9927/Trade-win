import type { DrawingStyle, DrawingToolId } from "@/lib/api/types";

export type CursorToolId =
  | "cursor_cross"
  | "cursor_dot"
  | "cursor_arrow"
  | "cursor_demonstration"
  | "cursor_magic"
  | "cursor_eraser";

export type AnyRailToolId = CursorToolId | DrawingToolId;

export type ToolSlotId =
  | "cursors"
  | "trend"
  | "fib_gann"
  | "patterns"
  | "forecast_measure"
  | "shapes"
  | "annotations";

export type AnchorRule =
  | { readonly kind: "cursor" }
  | { readonly kind: "fixed"; readonly count: number }
  | { readonly kind: "polyline"; readonly min: number; readonly max: number }
  | { readonly kind: "freehand" };

export interface ToolDefinition {
  readonly id: AnyRailToolId;
  readonly label: string;
  readonly slotId: ToolSlotId;
  readonly group: string | null;
  readonly shortcut?: string;
  readonly anchorRule: AnchorRule;
  readonly defaultStyle: DrawingStyle;
  readonly supportsLabel?: boolean;
  readonly helpText: string;
}

export interface ToolSlotGroup {
  readonly header: string | null;
  readonly tools: readonly ToolDefinition[];
}

export interface ToolSlotSpec {
  readonly id: ToolSlotId;
  readonly label: string;
  readonly defaultToolId: AnyRailToolId;
  readonly allowFavorites: boolean;
  readonly groups: readonly ToolSlotGroup[];
}

const DEFAULT_LINE_STYLE: DrawingStyle = {
  color: "#2962ff",
  line_width: 2,
  line_style: "solid",
  fill_color: null,
  fill_opacity: null,
};

const DEFAULT_SHADED_STYLE: DrawingStyle = {
  color: "#2962ff",
  line_width: 2,
  line_style: "solid",
  fill_color: "#2962ff",
  fill_opacity: 0.14,
};

const DEFAULT_HIGHLIGHTER_STYLE: DrawingStyle = {
  color: "#f2b53b",
  line_width: 10,
  line_style: "solid",
  fill_color: "#f2b53b",
  fill_opacity: 0.3,
};

const DEFAULT_LONG_STYLE: DrawingStyle = {
  color: "#0f9d84",
  line_width: 2,
  line_style: "solid",
  fill_color: "#0f9d84",
  fill_opacity: 0.18,
};

const DEFAULT_SHORT_STYLE: DrawingStyle = {
  color: "#d93a40",
  line_width: 2,
  line_style: "solid",
  fill_color: "#d93a40",
  fill_opacity: 0.18,
};

const DEFAULT_ANNOTATION_STYLE: DrawingStyle = {
  color: "#2962ff",
  line_width: 2,
  line_style: "solid",
  fill_color: "#2962ff",
  fill_opacity: 0.16,
};

function cursor(id: CursorToolId, label: string, helpText: string): ToolDefinition {
  return {
    id,
    label,
    slotId: "cursors",
    group: null,
    anchorRule: { kind: "cursor" },
    defaultStyle: DEFAULT_LINE_STYLE,
    helpText,
  };
}

function drawTool(
  id: DrawingToolId,
  label: string,
  slotId: ToolSlotId,
  group: string,
  anchorRule: AnchorRule,
  options?: {
    shortcut?: string;
    defaultStyle?: DrawingStyle;
    supportsLabel?: boolean;
    helpText?: string;
  },
): ToolDefinition {
  return {
    id,
    label,
    slotId,
    group,
    shortcut: options?.shortcut,
    anchorRule,
    defaultStyle: options?.defaultStyle ?? DEFAULT_LINE_STYLE,
    supportsLabel: options?.supportsLabel ?? false,
    helpText: options?.helpText ?? `Place ${label.toLowerCase()} on the chart.`,
  };
}

export const GROUP_1_SLOTS: readonly ToolSlotSpec[] = [
  {
    id: "cursors",
    label: "Cursors",
    defaultToolId: "cursor_cross",
    allowFavorites: true,
    groups: [
      {
        header: null,
        tools: [
          cursor("cursor_cross", "Cross", "Standard crosshair cursor for reading prices and times."),
          cursor("cursor_dot", "Dot", "Minimal dot cursor without crosshair lines."),
          cursor("cursor_arrow", "Arrow", "Clean pointer arrow without crosshair guidelines."),
          cursor("cursor_demonstration", "Demonstration", "Spotlight trail for presenting chart setups."),
          cursor("cursor_magic", "Magic", "Snaps cursor highlight to nearest candle OHLC."),
          cursor("cursor_eraser", "Eraser", "Click any drawing on the chart to delete it."),
        ],
      },
    ],
  },
  {
    id: "trend",
    label: "Trend tools",
    defaultToolId: "trendline",
    allowFavorites: true,
    groups: [
      {
        header: "LINES",
        tools: [
          drawTool("trendline", "Trendline", "trend", "LINES", { kind: "fixed", count: 2 }, { shortcut: "⌥ T" }),
          drawTool("ray", "Ray", "trend", "LINES", { kind: "fixed", count: 2 }),
          drawTool("info_line", "Info line", "trend", "LINES", { kind: "fixed", count: 2 }, { helpText: "Trendline showing price delta, percent change, and angle." }),
          drawTool("extended_line", "Extended line", "trend", "LINES", { kind: "fixed", count: 2 }),
          drawTool("trend_angle", "Trend angle", "trend", "LINES", { kind: "fixed", count: 2 }),
          drawTool("horizontal_line", "Horizontal line", "trend", "LINES", { kind: "fixed", count: 1 }, { shortcut: "⌥ H" }),
          drawTool("horizontal_ray", "Horizontal ray", "trend", "LINES", { kind: "fixed", count: 1 }, { shortcut: "⌥ J" }),
          drawTool("vertical_line", "Vertical line", "trend", "LINES", { kind: "fixed", count: 1 }, { shortcut: "⌥ V" }),
          drawTool("crossline", "Crossline", "trend", "LINES", { kind: "fixed", count: 1 }, { shortcut: "⌥ C" }),
        ],
      },
      {
        header: "CHANNELS",
        tools: [
          drawTool("parallel_channel", "Parallel channel", "trend", "CHANNELS", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("regression_trend", "Regression trend", "trend", "CHANNELS", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE, helpText: "Linear regression mean and ±2σ channel across the selected bar range." }),
          drawTool("flat_top_bottom", "Flat top/bottom", "trend", "CHANNELS", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("disjoint_channel", "Disjoint channel", "trend", "CHANNELS", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
        ],
      },
      {
        header: "PITCHFORKS",
        tools: [
          drawTool("pitchfork", "Pitchfork", "trend", "PITCHFORKS", { kind: "fixed", count: 3 }),
          drawTool("schiff_pitchfork", "Schiff pitchfork", "trend", "PITCHFORKS", { kind: "fixed", count: 3 }),
          drawTool("modified_schiff_pitchfork", "Modified Schiff pitchfork", "trend", "PITCHFORKS", { kind: "fixed", count: 3 }),
          drawTool("inside_pitchfork", "Inside pitchfork", "trend", "PITCHFORKS", { kind: "fixed", count: 3 }),
        ],
      },
    ],
  },
  {
    id: "fib_gann",
    label: "Gann and Fibonacci tools",
    defaultToolId: "fib_retracement",
    allowFavorites: true,
    groups: [
      {
        header: "FIBONACCI",
        tools: [
          drawTool("fib_retracement", "Fib retracement", "fib_gann", "FIBONACCI", { kind: "fixed", count: 2 }, { shortcut: "⌥ F", defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("trend_based_fib_extension", "Trend-based fib extension", "fib_gann", "FIBONACCI", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("fib_channel", "Fib channel", "fib_gann", "FIBONACCI", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("fib_time_zone", "Fib time zone", "fib_gann", "FIBONACCI", { kind: "fixed", count: 2 }),
          drawTool("fib_speed_resistance_fan", "Fib speed resistance fan", "fib_gann", "FIBONACCI", { kind: "fixed", count: 2 }),
          drawTool("trend_based_fib_time", "Trend-based fib time", "fib_gann", "FIBONACCI", { kind: "fixed", count: 3 }),
          drawTool("fib_circles", "Fib circles", "fib_gann", "FIBONACCI", { kind: "fixed", count: 2 }),
          drawTool("fib_spiral", "Fib spiral", "fib_gann", "FIBONACCI", { kind: "fixed", count: 2 }),
          drawTool("fib_speed_resistance_arcs", "Fib speed resistance arcs", "fib_gann", "FIBONACCI", { kind: "fixed", count: 2 }),
          drawTool("fib_wedge", "Fib wedge", "fib_gann", "FIBONACCI", { kind: "fixed", count: 3 }),
          drawTool("pitchfan", "Pitchfan", "fib_gann", "FIBONACCI", { kind: "fixed", count: 3 }),
        ],
      },
      {
        header: "GANN",
        tools: [
          drawTool("gann_box", "Gann box", "fib_gann", "GANN", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("gann_square_fixed", "Gann square fixed", "fib_gann", "GANN", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("gann_square", "Gann square", "fib_gann", "GANN", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("gann_fan", "Gann fan", "fib_gann", "GANN", { kind: "fixed", count: 2 }),
        ],
      },
    ],
  },
  {
    id: "patterns",
    label: "Patterns",
    defaultToolId: "xabcd_pattern",
    allowFavorites: true,
    groups: [
      {
        header: "CHART PATTERNS",
        tools: [
          drawTool("xabcd_pattern", "XABCD pattern", "patterns", "CHART PATTERNS", { kind: "fixed", count: 5 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("cypher_pattern", "Cypher pattern", "patterns", "CHART PATTERNS", { kind: "fixed", count: 5 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("head_and_shoulders", "Head and shoulders", "patterns", "CHART PATTERNS", { kind: "fixed", count: 7 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("abcd_pattern", "ABCD pattern", "patterns", "CHART PATTERNS", { kind: "fixed", count: 4 }),
          drawTool("triangle_pattern", "Triangle pattern", "patterns", "CHART PATTERNS", { kind: "fixed", count: 4 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("three_drives_pattern", "Three drives pattern", "patterns", "CHART PATTERNS", { kind: "fixed", count: 6 }),
        ],
      },
      {
        header: "ELLIOTT WAVES",
        tools: [
          drawTool("elliott_impulse_wave", "Elliott impulse wave (1·2·3·4·5)", "patterns", "ELLIOTT WAVES", { kind: "fixed", count: 6 }),
          drawTool("elliott_correction_wave", "Elliott correction wave (A·B·C)", "patterns", "ELLIOTT WAVES", { kind: "fixed", count: 4 }),
          drawTool("elliott_triangle_wave", "Elliott triangle wave (A·B·C·D·E)", "patterns", "ELLIOTT WAVES", { kind: "fixed", count: 6 }),
          drawTool("elliott_double_combo_wave", "Elliott double combo wave (W·X·Y)", "patterns", "ELLIOTT WAVES", { kind: "fixed", count: 4 }),
          drawTool("elliott_triple_combo_wave", "Elliott triple combo wave (W·X·Y·X·Z)", "patterns", "ELLIOTT WAVES", { kind: "fixed", count: 6 }),
        ],
      },
      {
        header: "CYCLES",
        tools: [
          drawTool("cyclic_lines", "Cyclic lines", "patterns", "CYCLES", { kind: "fixed", count: 2 }),
          drawTool("time_cycles", "Time cycles", "patterns", "CYCLES", { kind: "fixed", count: 2 }),
          drawTool("sine_line", "Sine line", "patterns", "CYCLES", { kind: "fixed", count: 2 }),
        ],
      },
    ],
  },
  {
    id: "forecast_measure",
    label: "Forecasting and measurement tools",
    defaultToolId: "long_position",
    allowFavorites: true,
    groups: [
      {
        header: "FORECASTING",
        tools: [
          drawTool("long_position", "Long position", "forecast_measure", "FORECASTING", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_LONG_STYLE, helpText: "Click entry and target/stop span to plot a long risk-reward setup." }),
          drawTool("short_position", "Short position", "forecast_measure", "FORECASTING", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHORT_STYLE, helpText: "Click entry and target/stop span to plot a short risk-reward setup." }),
          drawTool("position_forecast", "Position forecast", "forecast_measure", "FORECASTING", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("bars_pattern", "Bars pattern", "forecast_measure", "FORECASTING", { kind: "fixed", count: 2 }),
          drawTool("ghost_feed", "Ghost feed", "forecast_measure", "FORECASTING", { kind: "fixed", count: 2 }),
          drawTool("sector", "Sector", "forecast_measure", "FORECASTING", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
        ],
      },
      {
        header: "VOLUME-BASED",
        tools: [
          drawTool("anchored_vwap", "Anchored VWAP", "forecast_measure", "VOLUME-BASED", { kind: "fixed", count: 1 }, { helpText: "Click a bar to compute cumulative VWAP forward across loaded candles." }),
          drawTool("fixed_range_volume_profile", "Fixed range volume profile", "forecast_measure", "VOLUME-BASED", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE, helpText: "Select start and end bars to plot a horizontal volume-by-price histogram." }),
          drawTool("anchored_volume_profile", "Anchored volume profile", "forecast_measure", "VOLUME-BASED", { kind: "fixed", count: 1 }, { defaultStyle: DEFAULT_SHADED_STYLE, helpText: "Click a start bar to plot volume profile from that bar to the latest candle." }),
        ],
      },
      {
        header: "MEASURERS",
        tools: [
          drawTool("price_range", "Price range", "forecast_measure", "MEASURERS", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("date_range", "Date range", "forecast_measure", "MEASURERS", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("date_and_price_range", "Date and price range", "forecast_measure", "MEASURERS", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
        ],
      },
    ],
  },
  {
    id: "shapes",
    label: "Geometric shapes",
    defaultToolId: "brush",
    allowFavorites: true,
    groups: [
      {
        header: "BRUSHES",
        tools: [
          drawTool("brush", "Brush", "shapes", "BRUSHES", { kind: "freehand" }),
          drawTool("highlighter", "Highlighter", "shapes", "BRUSHES", { kind: "freehand" }, { defaultStyle: DEFAULT_HIGHLIGHTER_STYLE }),
        ],
      },
      {
        header: "ARROWS",
        tools: [
          drawTool("arrow_marker", "Arrow marker", "shapes", "ARROWS", { kind: "fixed", count: 2 }),
          drawTool("arrow", "Arrow", "shapes", "ARROWS", { kind: "fixed", count: 2 }),
          drawTool("arrow_mark_up", "Arrow mark up", "shapes", "ARROWS", { kind: "fixed", count: 1 }, { defaultStyle: DEFAULT_LONG_STYLE }),
          drawTool("arrow_mark_down", "Arrow mark down", "shapes", "ARROWS", { kind: "fixed", count: 1 }, { defaultStyle: DEFAULT_SHORT_STYLE }),
        ],
      },
      {
        header: "SHAPES",
        tools: [
          drawTool("rectangle", "Rectangle", "shapes", "SHAPES", { kind: "fixed", count: 2 }, { shortcut: "⌥ ⇧ R", defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("rotated_rectangle", "Rotated rectangle", "shapes", "SHAPES", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("path", "Path", "shapes", "SHAPES", { kind: "polyline", min: 2, max: 64 }, { helpText: "Click points to build a path; double-click or press Enter to finish." }),
          drawTool("circle", "Circle", "shapes", "SHAPES", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("ellipse", "Ellipse", "shapes", "SHAPES", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("polyline", "Polyline", "shapes", "SHAPES", { kind: "polyline", min: 2, max: 64 }, { helpText: "Click vertices; double-click or press Enter to finish." }),
          drawTool("triangle", "Triangle", "shapes", "SHAPES", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("arc", "Arc", "shapes", "SHAPES", { kind: "fixed", count: 3 }),
          drawTool("curve", "Curve", "shapes", "SHAPES", { kind: "fixed", count: 3 }),
          drawTool("double_curve", "Double curve", "shapes", "SHAPES", { kind: "fixed", count: 4 }),
        ],
      },
    ],
  },
  {
    id: "annotations",
    label: "Annotation tools",
    defaultToolId: "text",
    allowFavorites: true,
    groups: [
      {
        header: "TEXT AND NOTES",
        tools: [
          drawTool("text", "Text", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("note", "Note", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("price_note", "Price note", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 2 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("pin", "Pin", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("table", "Table", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("callout", "Callout", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 2 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("comment", "Comment", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("price_label", "Price label", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("signpost", "Signpost", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("flag_mark", "Flag mark", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
        ],
      },
      {
        header: "CONTENT",
        tools: [
          drawTool("image", "Image", "annotations", "CONTENT", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("post", "Post", "annotations", "CONTENT", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("idea", "Idea", "annotations", "CONTENT", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
        ],
      },
    ],
  },
];

const TOOL_BY_ID = new Map<AnyRailToolId, ToolDefinition>();
for (const slot of GROUP_1_SLOTS) {
  for (const group of slot.groups) {
    for (const tool of group.tools) {
      TOOL_BY_ID.set(tool.id, tool);
    }
  }
}

export function getToolDefinition(id: AnyRailToolId): ToolDefinition {
  const found = TOOL_BY_ID.get(id);
  if (!found) {
    throw new Error(`Unknown tool id: ${id}`);
  }
  return found;
}

export function isCursorTool(id: AnyRailToolId): id is CursorToolId {
  return getToolDefinition(id).slotId === "cursors";
}

export function allDrawableTools(): readonly ToolDefinition[] {
  return [...TOOL_BY_ID.values()].filter((tool) => !isCursorTool(tool.id));
}

export function allGroup1Tools(): readonly ToolDefinition[] {
  return [...TOOL_BY_ID.values()];
}

const ALT_SHORTCUTS: Readonly<Record<string, DrawingToolId>> = {
  KeyT: "trendline",
  KeyH: "horizontal_line",
  KeyJ: "horizontal_ray",
  KeyV: "vertical_line",
  KeyC: "crossline",
  KeyF: "fib_retracement",
};

export interface ShortcutKeyLike {
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly code: string;
}

/** Maps TradingView-style Alt/Option shortcuts (`⌥ T`, `⌥ H`, ..., `⌥ ⇧ R`) to tool IDs. */
export function matchToolShortcut(event: ShortcutKeyLike): DrawingToolId | null {
  if (!event.altKey || event.metaKey || event.ctrlKey) return null;
  if (event.shiftKey && event.code === "KeyR") return "rectangle";
  if (event.shiftKey) return null;
  return ALT_SHORTCUTS[event.code] ?? null;
}
