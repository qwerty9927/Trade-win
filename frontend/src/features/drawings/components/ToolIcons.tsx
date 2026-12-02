import type { AnyRailToolId } from "@/features/drawings/utils/toolCatalog";

interface IconProps {
  readonly id: AnyRailToolId;
  readonly className?: string;
}

function renderGlyph(id: AnyRailToolId) {
  switch (id) {
    // Cursors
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
    case "cursor_eraser":
      return <path d="m7.5 15.5-4-4 7.8-7.8 5.2 5.2-7.8 7.8H16M6.5 15.5h5" />;

    // Trend tools
    case "trendline":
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
    case "parallel_channel":
      return (
        <>
          <line x1="3.5" y1="12" x2="15" y2="4.5" />
          <line x1="5" y1="15.5" x2="16.5" y2="8" />
          <line x1="4.2" y1="13.8" x2="15.8" y2="6.2" strokeDasharray="2 2" />
        </>
      );

    // Fibonacci tools
    case "fib_retracement":
    case "trend_based_fib_extension":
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

    // Forecasting & measurement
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
    case "anchored_vwap":
      return (
        <>
          <path d="M3 14c3-2 6-5 14-8" />
          <circle cx="5" cy="13" r="1.6" fill="var(--background)" />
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

    // Geometric shapes & brushes
    case "brush":
      return <path d="M4 16c1.5-4 4-4.5 6-6.5l4.5-4.5 1.8 1.8-4.5 4.5c-2 2-2.5 4.5-6.5 6z" />;
    case "highlighter":
      return <path d="m5 15 2-4 7-7 3 3-7 7-4 2zM3.5 16.5h13" />;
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
      return <rect x="4" y="5" width="12" height="10" />;
    case "circle":
      return <circle cx="10" cy="10" r="6" />;
    case "triangle":
      return <path d="M10 4 16.5 15.5h-13z" />;

    // Annotations
    case "text":
      return <path d="M4.5 5.5V4h11v1.5M10 4v12M7.5 16h5" />;
    case "callout":
      return <path d="M4 5h12v8H9l-3.5 3v-3H4z" />;
    case "price_label":
      return <path d="M3.5 10 7.5 6H16v8H7.5z" />;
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
