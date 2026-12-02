"""Drawing domain types. Inputs (`NewDrawing`, `DrawingChanges`) are pre-validated."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from domain.value_objects.drawing_tool import DrawingLineStyle, DrawingTool
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId


@dataclass(frozen=True, slots=True)
class DrawingAnchor:
    """Chart coordinate anchor `(unix_seconds, price)` for a drawing vertex."""

    time: int
    price: Decimal


@dataclass(frozen=True, slots=True)
class DrawingStyle:
    """Visual styling attributes for a persisted drawing."""

    color: str
    line_width: int
    line_style: DrawingLineStyle
    fill_color: str | None = None
    fill_opacity: float | None = None


@dataclass(frozen=True, slots=True)
class Drawing:
    """Persisted chart drawing aggregate."""

    id: str
    product_id: ProductId
    interval: Interval | None
    tool: DrawingTool
    anchors: list[DrawingAnchor]
    style: DrawingStyle
    label: str | None
    locked: bool
    visible: bool
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class NewDrawing:
    """Validated input for creating a drawing."""

    product_id: ProductId
    interval: Interval | None
    tool: DrawingTool
    anchors: list[DrawingAnchor]
    style: DrawingStyle
    label: str | None = None
    locked: bool = False
    visible: bool = True


@dataclass(frozen=True, slots=True)
class DrawingChanges:
    """Validated partial update payload for a drawing."""

    anchors: list[DrawingAnchor] | None = None
    style: DrawingStyle | None = None
    label: str | None = None
    clear_label: bool = False
    locked: bool | None = None
    visible: bool | None = None

    def is_empty(self) -> bool:
        """Return True when no fields are scheduled for modification."""
        return (
            self.anchors is None
            and self.style is None
            and self.label is None
            and not self.clear_label
            and self.locked is None
            and self.visible is None
        )
