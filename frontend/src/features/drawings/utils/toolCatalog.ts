import type { DrawingStyle, DrawingToolId } from "@/features/drawings/types/drawing";

export type CursorToolId =
  | "cursor_cross"
  | "cursor_dot"
  | "cursor_arrow"
  | "cursor_eraser";

export type AnyRailToolId = CursorToolId | DrawingToolId;

export type ToolSlotId =
  | "cursors"
  | "trend"
  | "fib_gann"
  | "forecast_measure"
  | "shapes"
  | "annotations";

export type AnchorRule =
  | { readonly kind: "cursor" }
  | { readonly kind: "fixed"; readonly count: number }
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
          drawTool("extended_line", "Extended line", "trend", "LINES", { kind: "fixed", count: 2 }),
          drawTool("horizontal_line", "Horizontal line", "trend", "LINES", { kind: "fixed", count: 1 }, { shortcut: "⌥ H" }),
          drawTool("horizontal_ray", "Horizontal ray", "trend", "LINES", { kind: "fixed", count: 1 }, { shortcut: "⌥ J" }),
          drawTool("vertical_line", "Vertical line", "trend", "LINES", { kind: "fixed", count: 1 }, { shortcut: "⌥ V" }),
        ],
      },
      {
        header: "CHANNELS",
        tools: [
          drawTool("parallel_channel", "Parallel channel", "trend", "CHANNELS", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
        ],
      },
    ],
  },
  {
    id: "fib_gann",
    label: "Fibonacci tools",
    defaultToolId: "fib_retracement",
    allowFavorites: true,
    groups: [
      {
        header: "FIBONACCI",
        tools: [
          drawTool("fib_retracement", "Fib retracement", "fib_gann", "FIBONACCI", { kind: "fixed", count: 2 }, { shortcut: "⌥ F", defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("trend_based_fib_extension", "Trend-based fib extension", "fib_gann", "FIBONACCI", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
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
        ],
      },
      {
        header: "VOLUME-BASED",
        tools: [
          drawTool("anchored_vwap", "Anchored VWAP", "forecast_measure", "VOLUME-BASED", { kind: "fixed", count: 1 }, { helpText: "Click a bar to compute cumulative VWAP forward across loaded candles." }),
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
    defaultToolId: "rectangle",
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
          drawTool("arrow", "Arrow", "shapes", "ARROWS", { kind: "fixed", count: 2 }),
          drawTool("arrow_mark_up", "Arrow mark up", "shapes", "ARROWS", { kind: "fixed", count: 1 }, { defaultStyle: DEFAULT_LONG_STYLE }),
          drawTool("arrow_mark_down", "Arrow mark down", "shapes", "ARROWS", { kind: "fixed", count: 1 }, { defaultStyle: DEFAULT_SHORT_STYLE }),
        ],
      },
      {
        header: "SHAPES",
        tools: [
          drawTool("rectangle", "Rectangle", "shapes", "SHAPES", { kind: "fixed", count: 2 }, { shortcut: "⌥ ⇧ R", defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("circle", "Circle", "shapes", "SHAPES", { kind: "fixed", count: 2 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
          drawTool("triangle", "Triangle", "shapes", "SHAPES", { kind: "fixed", count: 3 }, { defaultStyle: DEFAULT_SHADED_STYLE }),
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
          drawTool("callout", "Callout", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 2 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
          drawTool("price_label", "Price label", "annotations", "TEXT AND NOTES", { kind: "fixed", count: 1 }, { supportsLabel: true, defaultStyle: DEFAULT_ANNOTATION_STYLE }),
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
