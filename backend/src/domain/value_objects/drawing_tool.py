"""Drawing value objects: tool identifiers, line styles, colors, and labels."""

from dataclasses import dataclass
from enum import StrEnum

from domain.constants.drawing import (
    MAX_LABEL_LEN,
    MAX_STROKE_WIDTH,
    MIN_STROKE_WIDTH,
)
from domain.errors import ValidationError


class DrawingTool(StrEnum):
    """Supported drawable tool identifiers across Group 1 Slots 2 through 7."""

    # Slot 2 — Trend tools
    TRENDLINE = "trendline"
    RAY = "ray"
    INFO_LINE = "info_line"
    EXTENDED_LINE = "extended_line"
    TREND_ANGLE = "trend_angle"
    HORIZONTAL_LINE = "horizontal_line"
    HORIZONTAL_RAY = "horizontal_ray"
    VERTICAL_LINE = "vertical_line"
    CROSSLINE = "crossline"
    PARALLEL_CHANNEL = "parallel_channel"
    REGRESSION_TREND = "regression_trend"
    FLAT_TOP_BOTTOM = "flat_top_bottom"
    DISJOINT_CHANNEL = "disjoint_channel"
    PITCHFORK = "pitchfork"
    SCHIFF_PITCHFORK = "schiff_pitchfork"
    MODIFIED_SCHIFF_PITCHFORK = "modified_schiff_pitchfork"
    INSIDE_PITCHFORK = "inside_pitchfork"

    # Slot 3 — Gann and Fibonacci tools
    FIB_RETRACEMENT = "fib_retracement"
    TREND_BASED_FIB_EXTENSION = "trend_based_fib_extension"
    FIB_CHANNEL = "fib_channel"
    FIB_TIME_ZONE = "fib_time_zone"
    FIB_SPEED_RESISTANCE_FAN = "fib_speed_resistance_fan"
    TREND_BASED_FIB_TIME = "trend_based_fib_time"
    FIB_CIRCLES = "fib_circles"
    FIB_SPIRAL = "fib_spiral"
    FIB_SPEED_RESISTANCE_ARCS = "fib_speed_resistance_arcs"
    FIB_WEDGE = "fib_wedge"
    PITCHFAN = "pitchfan"
    GANN_BOX = "gann_box"
    GANN_SQUARE_FIXED = "gann_square_fixed"
    GANN_SQUARE = "gann_square"
    GANN_FAN = "gann_fan"

    # Slot 4 — Patterns
    XABCD_PATTERN = "xabcd_pattern"
    CYPHER_PATTERN = "cypher_pattern"
    HEAD_AND_SHOULDERS = "head_and_shoulders"
    ABCD_PATTERN = "abcd_pattern"
    TRIANGLE_PATTERN = "triangle_pattern"
    THREE_DRIVES_PATTERN = "three_drives_pattern"
    ELLIOTT_IMPULSE_WAVE = "elliott_impulse_wave"
    ELLIOTT_CORRECTION_WAVE = "elliott_correction_wave"
    ELLIOTT_TRIANGLE_WAVE = "elliott_triangle_wave"
    ELLIOTT_DOUBLE_COMBO_WAVE = "elliott_double_combo_wave"
    ELLIOTT_TRIPLE_COMBO_WAVE = "elliott_triple_combo_wave"
    CYCLIC_LINES = "cyclic_lines"
    TIME_CYCLES = "time_cycles"
    SINE_LINE = "sine_line"

    # Slot 5 — Forecasting and measurement tools
    LONG_POSITION = "long_position"
    SHORT_POSITION = "short_position"
    POSITION_FORECAST = "position_forecast"
    BARS_PATTERN = "bars_pattern"
    GHOST_FEED = "ghost_feed"
    SECTOR = "sector"
    ANCHORED_VWAP = "anchored_vwap"
    FIXED_RANGE_VOLUME_PROFILE = "fixed_range_volume_profile"
    ANCHORED_VOLUME_PROFILE = "anchored_volume_profile"
    PRICE_RANGE = "price_range"
    DATE_RANGE = "date_range"
    DATE_AND_PRICE_RANGE = "date_and_price_range"

    # Slot 6 — Geometric shapes
    BRUSH = "brush"
    HIGHLIGHTER = "highlighter"
    ARROW_MARKER = "arrow_marker"
    ARROW = "arrow"
    ARROW_MARK_UP = "arrow_mark_up"
    ARROW_MARK_DOWN = "arrow_mark_down"
    RECTANGLE = "rectangle"
    ROTATED_RECTANGLE = "rotated_rectangle"
    PATH = "path"
    CIRCLE = "circle"
    ELLIPSE = "ellipse"
    POLYLINE = "polyline"
    TRIANGLE = "triangle"
    ARC = "arc"
    CURVE = "curve"
    DOUBLE_CURVE = "double_curve"

    # Slot 7 — Annotation tools
    TEXT = "text"
    NOTE = "note"
    PRICE_NOTE = "price_note"
    PIN = "pin"
    TABLE = "table"
    CALLOUT = "callout"
    COMMENT = "comment"
    PRICE_LABEL = "price_label"
    SIGNPOST = "signpost"
    FLAG_MARK = "flag_mark"
    IMAGE = "image"
    POST = "post"
    IDEA = "idea"

    @classmethod
    def parse(cls, raw: str) -> "DrawingTool":
        """Parse a drawing tool identifier case-insensitively."""
        trimmed = raw.strip().lower()

        for member in cls:
            if member.value == trimmed:
                return member
        raise ValidationError(f"tool: unsupported drawing tool '{raw[:32]}'")


class DrawingLineStyle(StrEnum):
    """Supported stroke dash patterns for drawings."""

    SOLID = "solid"
    DASHED = "dashed"
    DOTTED = "dotted"

    @classmethod
    def parse(cls, raw: str) -> "DrawingLineStyle":
        """Parse a line style case-insensitively."""
        trimmed = raw.strip().lower()

        for member in cls:
            if member.value == trimmed:
                return member
        raise ValidationError("style.line_style: must be one of solid, dashed, dotted")


@dataclass(frozen=True, slots=True)
class HexColor:
    """Validated `#rrggbb` color string."""

    value: str

    @classmethod
    def parse(cls, raw: str, *, field: str = "style.color") -> "HexColor":
        """Validate and lowercase a `#RRGGBB` hex color."""
        trimmed = raw.strip()

        if len(trimmed) == 7 and trimmed.startswith("#") and _is_hex(trimmed[1:]):
            return cls(trimmed.lower())
        raise ValidationError(f"{field}: must be a #RRGGBB hex color")

    def __str__(self) -> str:
        return self.value


def parse_stroke_width(width: int) -> int:
    """Validate stroke width bounds."""

    if MIN_STROKE_WIDTH <= width <= MAX_STROKE_WIDTH:
        return width
    raise ValidationError(
        f"style.line_width: must be between {MIN_STROKE_WIDTH} and {MAX_STROKE_WIDTH}"
    )


def parse_fill_opacity(opacity: float | None) -> float | None:
    """Validate optional fill opacity in [0.0, 1.0]."""

    if opacity is None:
        return None

    if 0.0 <= opacity <= 1.0:
        return float(opacity)
    raise ValidationError("style.fill_opacity: must be between 0 and 1")


def parse_drawing_label(raw: str | None) -> str | None:
    """Trim and validate an optional annotation label."""

    if raw is None:
        return None
    trimmed = raw.strip()

    if not trimmed:
        return None

    if len(trimmed) > MAX_LABEL_LEN:
        raise ValidationError(f"label: must be at most {MAX_LABEL_LEN} characters")

    if any(not (ch.isprintable() or ch == "\n") for ch in trimmed):
        raise ValidationError("label: contains non-printable control characters")
    return trimmed


def _is_hex(digits: str) -> bool:
    return all(ch in "0123456789abcdefABCDEF" for ch in digits)
