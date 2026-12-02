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
    """Supported basic-trading drawable tool identifiers across Group 1."""

    # Trend tools
    TRENDLINE = "trendline"
    RAY = "ray"
    EXTENDED_LINE = "extended_line"
    HORIZONTAL_LINE = "horizontal_line"
    HORIZONTAL_RAY = "horizontal_ray"
    VERTICAL_LINE = "vertical_line"
    PARALLEL_CHANNEL = "parallel_channel"

    # Fibonacci tools
    FIB_RETRACEMENT = "fib_retracement"
    TREND_BASED_FIB_EXTENSION = "trend_based_fib_extension"

    # Forecasting and measurement tools
    LONG_POSITION = "long_position"
    SHORT_POSITION = "short_position"
    ANCHORED_VWAP = "anchored_vwap"
    PRICE_RANGE = "price_range"
    DATE_RANGE = "date_range"
    DATE_AND_PRICE_RANGE = "date_and_price_range"

    # Geometric shapes
    BRUSH = "brush"
    HIGHLIGHTER = "highlighter"
    ARROW = "arrow"
    ARROW_MARK_UP = "arrow_mark_up"
    ARROW_MARK_DOWN = "arrow_mark_down"
    RECTANGLE = "rectangle"
    CIRCLE = "circle"
    TRIANGLE = "triangle"

    # Annotation tools
    TEXT = "text"
    CALLOUT = "callout"
    PRICE_LABEL = "price_label"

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
