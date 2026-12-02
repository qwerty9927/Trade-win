import type { AnyRailToolId, ToolSlotId } from "@/lib/drawings/catalog";

interface IconProps {
  readonly id: AnyRailToolId;
  readonly className?: string;
}

const SLOT_OF_TOOL_FALLBACK: Record<AnyRailToolId, ToolSlotId> = {
  cursor_cross: "cursors",
  cursor_dot: "cursors",
  cursor_arrow: "cursors",
  cursor_demonstration: "cursors",
  cursor_magic: "cursors",
  cursor_eraser: "cursors",
  trendline: "trend",
  ray: "trend",
  info_line: "trend",
  extended_line: "trend",
  trend_angle: "trend",
  horizontal_line: "trend",
  horizontal_ray: "trend",
  vertical_line: "trend",
  crossline: "trend",
  parallel_channel: "trend",
  regression_trend: "trend",
  flat_top_bottom: "trend",
  disjoint_channel: "trend",
  pitchfork: "trend",
  schiff_pitchfork: "trend",
  modified_schiff_pitchfork: "trend",
  inside_pitchfork: "trend",
  fib_retracement: "fib_gann",
  trend_based_fib_extension: "fib_gann",
  fib_channel: "fib_gann",
  fib_time_zone: "fib_gann",
  fib_speed_resistance_fan: "fib_gann",
  trend_based_fib_time: "fib_gann",
  fib_circles: "fib_gann",
  fib_spiral: "fib_gann",
  fib_speed_resistance_arcs: "fib_gann",
  fib_wedge: "fib_gann",
  pitchfan: "fib_gann",
  gann_box: "fib_gann",
  gann_square_fixed: "fib_gann",
  gann_square: "fib_gann",
  gann_fan: "fib_gann",
  xabcd_pattern: "patterns",
  cypher_pattern: "patterns",
  head_and_shoulders: "patterns",
  abcd_pattern: "patterns",
  triangle_pattern: "patterns",
  three_drives_pattern: "patterns",
  elliott_impulse_wave: "patterns",
  elliott_correction_wave: "patterns",
  elliott_triangle_wave: "patterns",
  elliott_double_combo_wave: "patterns",
  elliott_triple_combo_wave: "patterns",
  cyclic_lines: "patterns",
  time_cycles: "patterns",
  sine_line: "patterns",
  long_position: "forecast_measure",
  short_position: "forecast_measure",
  position_forecast: "forecast_measure",
  bars_pattern: "forecast_measure",
  ghost_feed: "forecast_measure",
  sector: "forecast_measure",
  anchored_vwap: "forecast_measure",
  fixed_range_volume_profile: "forecast_measure",
  anchored_volume_profile: "forecast_measure",
  price_range: "forecast_measure",
  date_range: "forecast_measure",
  date_and_price_range: "forecast_measure",
  brush: "shapes",
  highlighter: "shapes",
  arrow_marker: "shapes",
  arrow: "shapes",
  arrow_mark_up: "shapes",
  arrow_mark_down: "shapes",
  rectangle: "shapes",
  rotated_rectangle: "shapes",
  path: "shapes",
  circle: "shapes",
  ellipse: "shapes",
  polyline: "shapes",
  triangle: "shapes",
  arc: "shapes",
  curve: "shapes",
  double_curve: "shapes",
  text: "annotations",
  note: "annotations",
  price_note: "annotations",
  pin: "annotations",
  table: "annotations",
  callout: "annotations",
  comment: "annotations",
  price_label: "annotations",
  signpost: "annotations",
  flag_mark: "annotations",
  image: "annotations",
  post: "annotations",
  idea: "annotations",
};

function renderGlyph(id: AnyRailToolId) {
  switch (id) {
    // Slot 1 — Cursors
    case "cursor_cross":
      return (
        <>
          <path d="M10 3v5M10 12v5M3 10h5M12 10h5" />
          <circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none" />
        </>
      );
    case "cursor_dot":
      return <circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none" />;
    case "cursor_arrow":
      return <path d="M5 3.5 14.5 10l-4.2 1.2-2.1 4.3z" />;
    case "cursor_demonstration":
      return (
        <>
          <circle cx="10" cy="10" r="3" fill="currentColor" stroke="none" />
          <circle cx="10" cy="10" r="6.5" strokeDasharray="2 2" />
        </>
      );
    case "cursor_magic":
      return (
        <>
          <path d="M4 16 12.5 7.5M14 4v2.5M14 9v1M11.5 6.5H13M15 6.5h1.5" />
          <circle cx="14" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
        </>
      );
    case "cursor_eraser":
      return <path d="m7.5 15.5-4-4 7.8-7.8 5.2 5.2-7.8 7.8H16M6.5 15.5h5" />;

    // Slot 2 — Lines, Channels, Pitchforks
    case "trendline":
    case "info_line":
      return (
        <>
          <line x1="4" y1="15" x2="16" y2="5" />
          <circle cx="4" cy="15" r="1.6" fill="var(--background)" />
          <circle cx="16" cy="5" r="1.6" fill="var(--background)" />
        </>
      );
    case "ray":
      return (
        <>
          <line x1="4" y1="15" x2="17" y2="4" />
          <circle cx="4" cy="15" r="1.6" fill="var(--background)" />
          <circle cx="11.5" cy="8.7" r="1.5" fill="var(--background)" />
        </>
      );
    case "extended_line":
      return (
        <>
          <line x1="2.5" y1="16.5" x2="17.5" y2="3.5" />
          <circle cx="7" cy="12.6" r="1.5" fill="var(--background)" />
          <circle cx="13" cy="7.4" r="1.5" fill="var(--background)" />
        </>
      );
    case "trend_angle":
      return (
        <>
          <path d="M4 15h12M4 15l10-9" />
          <path d="M10.5 15a6.5 6.5 0 0 0-2-4.6" />
        </>
      );
    case "horizontal_line":
      return (
        <>
          <line x1="2.5" y1="10" x2="17.5" y2="10" />
          <circle cx="10" cy="10" r="1.6" fill="var(--background)" />
        </>
      );
    case "horizontal_ray":
      return (
        <>
          <line x1="5" y1="10" x2="17.5" y2="10" />
          <circle cx="5" cy="10" r="1.6" fill="var(--background)" />
        </>
      );
    case "vertical_line":
      return (
        <>
          <line x1="10" y1="2.5" x2="10" y2="17.5" />
          <circle cx="10" cy="10" r="1.6" fill="var(--background)" />
        </>
      );
    case "crossline":
      return (
        <>
          <line x1="2.5" y1="10" x2="17.5" y2="10" />
          <line x1="10" y1="2.5" x2="10" y2="17.5" />
          <circle cx="10" cy="10" r="1.6" fill="var(--background)" />
        </>
      );
    case "parallel_channel":
    case "regression_trend":
    case "flat_top_bottom":
    case "disjoint_channel":
      return (
        <>
          <line x1="3.5" y1="12" x2="15" y2="4.5" />
          <line x1="5" y1="15.5" x2="16.5" y2="8" />
          <line x1="4.2" y1="13.8" x2="15.8" y2="6.2" strokeDasharray="2 2" />
        </>
      );
    case "pitchfork":
    case "schiff_pitchfork":
    case "modified_schiff_pitchfork":
    case "inside_pitchfork":
      return (
        <>
          <path d="M3.5 16 15.5 4M6 7.5 13.5 2M12.5 14 18 8.5M6 7.5l6.5 6.5" />
        </>
      );

    // Slot 3 — Gann and Fibonacci
    case "fib_retracement":
    case "trend_based_fib_extension":
    case "fib_channel":
    case "fib_time_zone":
    case "trend_based_fib_time":
      return (
        <>
          <line x1="3" y1="4.5" x2="17" y2="4.5" />
          <line x1="3" y1="8.2" x2="17" y2="8.2" strokeDasharray="2 1.5" />
          <line x1="3" y1="11.8" x2="17" y2="11.8" strokeDasharray="2 1.5" />
          <line x1="3" y1="15.5" x2="17" y2="15.5" />
          <circle cx="5" cy="15.5" r="1.4" fill="var(--background)" />
          <circle cx="15" cy="4.5" r="1.4" fill="var(--background)" />
        </>
      );
    case "fib_speed_resistance_fan":
    case "fib_wedge":
    case "pitchfan":
    case "gann_fan":
      return (
        <>
          <path d="M4 16 16 4M4 16l12-7M4 16l7-12M4 16h12M4 16V4" />
        </>
      );
    case "fib_circles":
    case "fib_spiral":
    case "fib_speed_resistance_arcs":
      return (
        <>
          <circle cx="10" cy="10" r="6.5" />
          <circle cx="10" cy="10" r="3.5" strokeDasharray="2 1.5" />
          <circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none" />
        </>
      );
    case "gann_box":
    case "gann_square_fixed":
    case "gann_square":
      return (
        <>
          <rect x="3.5" y="3.5" width="13" height="13" />
          <line x1="3.5" y1="16.5" x2="16.5" y2="3.5" />
          <line x1="3.5" y1="10" x2="16.5" y2="10" />
          <line x1="10" y1="3.5" x2="10" y2="16.5" />
        </>
      );

    // Slot 4 — Patterns
    case "xabcd_pattern":
    case "cypher_pattern":
    case "head_and_shoulders":
    case "abcd_pattern":
    case "three_drives_pattern":
      return (
        <>
          <path d="M3 14 7 6l3.5 7 3.5-8 3 9" />
          <circle cx="3" cy="14" r="1.2" fill="var(--background)" />
          <circle cx="7" cy="6" r="1.2" fill="var(--background)" />
          <circle cx="10.5" cy="13" r="1.2" fill="var(--background)" />
          <circle cx="14" cy="5" r="1.2" fill="var(--background)" />
        </>
      );
    case "triangle_pattern":
      return <path d="M3.5 15 10 4.5 16.5 15z" />;
    case "elliott_impulse_wave":
    case "elliott_correction_wave":
    case "elliott_triangle_wave":
    case "elliott_double_combo_wave":
    case "elliott_triple_combo_wave":
      return <path d="M2.5 14 6 6l3 6.5 3.5-8 2.5 7 2.5-5.5" />;
    case "cyclic_lines":
    case "time_cycles":
    case "sine_line":
      return <path d="M2.5 10c2-5 4-5 5.5 0s3.5 5 5.5 0 3-5 4 0" />;

    // Slot 5 — Forecasting & Measurement
    case "long_position":
      return (
        <>
          <rect x="4" y="4" width="12" height="6" opacity="0.3" fill="currentColor" stroke="none" />
          <rect x="4" y="10" width="12" height="6" />
          <line x1="3" y1="10" x2="17" y2="10" />
        </>
      );
    case "short_position":
      return (
        <>
          <rect x="4" y="4" width="12" height="6" />
          <rect x="4" y="10" width="12" height="6" opacity="0.3" fill="currentColor" stroke="none" />
          <line x1="3" y1="10" x2="17" y2="10" />
        </>
      );
    case "position_forecast":
    case "bars_pattern":
    case "ghost_feed":
    case "sector":
      return (
        <>
          <path d="M4 15v-5M8 15V8M12 15v-4M16 15V5" />
          <path d="m4 10 4-3 4 2 4-4" />
        </>
      );
    case "anchored_vwap":
      return (
        <>
          <path d="M3 14c3-2 6-5 14-8" />
          <circle cx="5" cy="13" r="1.6" fill="var(--background)" />
        </>
      );
    case "fixed_range_volume_profile":
    case "anchored_volume_profile":
      return (
        <>
          <line x1="4" y1="3.5" x2="4" y2="16.5" />
          <path d="M4 5.5h8M4 8.5h11M4 11.5h6M4 14.5h9" strokeWidth={2.2} />
        </>
      );
    case "price_range":
    case "date_range":
    case "date_and_price_range":
      return (
        <>
          <rect x="4" y="5" width="12" height="10" rx="1" />
          <path d="M10 7v6M7.5 9.5 10 7l2.5 2.5" />
        </>
      );

    // Slot 6 — Geometric Shapes & Brushes
    case "brush":
      return <path d="M4 16c1.5-4 4-4.5 6-6.5l4.5-4.5 1.8 1.8-4.5 4.5c-2 2-2.5 4.5-6.5 6z" />;
    case "highlighter":
      return <path d="m5 15 2-4 7-7 3 3-7 7-4 2zM3.5 16.5h13" />;
    case "arrow_marker":
    case "arrow":
      return (
        <>
          <line x1="4" y1="15" x2="15.5" y2="4.5" />
          <path d="M10.5 4.5h5v5" />
        </>
      );
    case "arrow_mark_up":
      return <path d="M10 16V4M5.5 8.5 10 4l4.5 4.5" />;
    case "arrow_mark_down":
      return <path d="M10 4v12M5.5 11.5 10 16l4.5-4.5" />;
    case "rectangle":
    case "rotated_rectangle":
      return <rect x="4" y="5" width="12" height="10" />;
    case "circle":
    case "ellipse":
      return <ellipse cx="10" cy="10" rx="6.5" ry="5" />;
    case "triangle":
      return <path d="M10 4 16.5 15.5h-13z" />;
    case "path":
    case "polyline":
      return <path d="M3.5 14.5 8 7.5l4.5 5 4-7" />;
    case "arc":
    case "curve":
    case "double_curve":
      return <path d="M3.5 14c1.5-6.5 11.5-6.5 13 0" />;

    // Slot 7 — Annotations
    case "text":
      return <path d="M4.5 5.5V4h11v1.5M10 4v12M7.5 16h5" />;
    case "note":
    case "price_note":
    case "table":
    case "post":
      return (
        <>
          <rect x="4" y="4" width="12" height="12" rx="1.5" />
          <path d="M7 8h6M7 11.5h4" />
        </>
      );
    case "callout":
    case "comment":
      return <path d="M4 5h12v8H9l-3.5 3v-3H4z" />;
    case "price_label":
      return <path d="M3.5 10 7.5 6H16v8H7.5z" />;
    case "pin":
      return (
        <>
          <path d="M10 17s5-4.2 5-8a5 5 0 1 0-10 0c0 3.8 5 8 5 8z" />
          <circle cx="10" cy="9" r="1.5" />
        </>
      );
    case "signpost":
    case "flag_mark":
      return <path d="M5.5 16.5v-13h9l-2 3.2 2 3.3h-9" />;
    case "image":
      return (
        <>
          <rect x="3.5" y="4.5" width="13" height="11" rx="1.5" />
          <path d="m4.5 13.5 3.5-3.5 2.5 2.5 2.5-3 2.5 4" />
        </>
      );
    case "idea":
      return (
        <>
          <path d="M7.5 13.5h5M8 16h4M10 3.5a4.5 4.5 0 0 0-2.5 8.2V13.5h5v-1.8A4.5 4.5 0 0 0 10 3.5z" />
        </>
      );
    default: {
      const slot = SLOT_OF_TOOL_FALLBACK[id];
      return <circle cx="10" cy="10" r={slot === "cursors" ? 3 : 5} />;
    }
  }
}

export function ToolIcon({ id, className = "h-5 w-5" }: IconProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {renderGlyph(id)}
    </svg>
  );
}
