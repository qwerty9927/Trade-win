"""Drawing request/response schemas and their validation into domain inputs."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_serializer

from api.dto.common import join_validation_errors
from domain.constants.drawing import (
    DEFAULT_DRAWING_PAGE_LIMIT,
    MAX_ANCHORS_PER_DRAWING,
    MIN_ANCHORS_PER_DRAWING,
)
from domain.entities.drawing import (
    Drawing,
    DrawingAnchor,
    DrawingChanges,
    DrawingStyle,
    NewDrawing,
)
from domain.errors import ValidationError
from domain.value_objects.drawing_tool import (
    DrawingLineStyle,
    DrawingTool,
    HexColor,
    parse_drawing_label,
    parse_fill_opacity,
    parse_stroke_width,
)
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from shared.helpers import format_decimal, strip_to_none
from shared.pagination import MAX_PAGE, MAX_PAGE_SIZE, Pagination

DEFAULT_STROKE_COLOR = "#2962ff"
DEFAULT_STROKE_WIDTH = 2


class DrawingAnchorPayload(BaseModel):
    """Request payload for a drawing vertex `(unix_seconds, price)`."""

    model_config = ConfigDict(extra="forbid")

    time: StrictInt
    price: Decimal

    def to_domain(self, index: int) -> tuple[DrawingAnchor | None, str | None]:
        """Validate anchor time and finite non-negative price."""
        errors: list[str] = []

        if self.time < 0:
            errors.append(f"anchors.{index}.time: must be >= 0")

        if not self.price.is_finite() or self.price < 0:
            errors.append(f"anchors.{index}.price: must be a finite non-negative decimal")

        if errors:
            return (None, "; ".join(errors))
        return (DrawingAnchor(time=int(self.time), price=self.price), None)


class DrawingStylePayload(BaseModel):
    """Request payload for drawing visual styling."""

    model_config = ConfigDict(extra="forbid")

    color: str = DEFAULT_STROKE_COLOR
    line_width: StrictInt = DEFAULT_STROKE_WIDTH
    line_style: str = DrawingLineStyle.SOLID.value
    fill_color: str | None = None
    fill_opacity: float | None = None

    def to_domain(self) -> tuple[DrawingStyle | None, str | None]:
        """Validate color, width, line style, and optional fill fields."""
        color_val, color_err = _parse_hex_color(self.color, field="style.color")
        width_val, width_err = _parse_width(int(self.line_width))
        style_val, style_err = _parse_line_style(self.line_style)
        fill_val, fill_err = (
            _parse_hex_color(self.fill_color, field="style.fill_color")
            if self.fill_color is not None
            else (None, None)
        )
        opacity_val, opacity_err = _parse_opacity(self.fill_opacity)

        errors = [color_err, width_err, style_err, fill_err, opacity_err]

        if any(err is not None for err in errors):
            return (None, "; ".join(err for err in errors if err is not None))
        assert color_val is not None and width_val is not None and style_val is not None
        return (
            DrawingStyle(
                color=color_val,
                line_width=width_val,
                line_style=style_val,
                fill_color=fill_val,
                fill_opacity=opacity_val,
            ),
            None,
        )


class DrawingCreate(BaseModel):
    """Request payload for persisting a new chart drawing."""

    model_config = ConfigDict(extra="forbid")

    product_id: str
    interval: str | None = None
    tool: str
    anchors: list[DrawingAnchorPayload]
    style: DrawingStylePayload = Field(default_factory=DrawingStylePayload)
    label: str | None = None
    locked: bool = False
    visible: bool = True

    def to_domain(self) -> NewDrawing:
        """Validate all fields and convert into `NewDrawing`."""
        product_val, product_err = _parse_product(self.product_id)
        interval_val, interval_err = _parse_optional_interval(self.interval)
        tool_val, tool_err = _parse_tool(self.tool)
        anchors_val, anchors_err = _parse_anchors(self.anchors)
        style_val, style_err = self.style.to_domain()
        label_val, label_err = _parse_label(self.label)

        errors = [product_err, interval_err, tool_err, anchors_err, style_err, label_err]

        if (
            product_val is not None
            and tool_val is not None
            and anchors_val is not None
            and style_val is not None
            and all(err is None for err in errors)
        ):
            return NewDrawing(
                product_id=product_val,
                interval=interval_val,
                tool=tool_val,
                anchors=anchors_val,
                style=style_val,
                label=label_val,
                locked=self.locked,
                visible=self.visible,
            )
        raise join_validation_errors(errors)


class DrawingUpdate(BaseModel):
    """Request payload for partially updating a chart drawing."""

    model_config = ConfigDict(extra="forbid")

    anchors: list[DrawingAnchorPayload] | None = None
    style: DrawingStylePayload | None = None
    label: str | None = None
    clear_label: bool = False
    locked: bool | None = None
    visible: bool | None = None

    def to_domain(self) -> DrawingChanges:
        """Validate present fields and convert into `DrawingChanges`."""
        anchors_val: list[DrawingAnchor] | None = None
        anchors_err: str | None = None

        if self.anchors is not None:
            anchors_val, anchors_err = _parse_anchors(self.anchors)

        style_val: DrawingStyle | None = None
        style_err: str | None = None

        if self.style is not None:
            style_val, style_err = self.style.to_domain()

        label_val: str | None = None
        label_err: str | None = None
        clear_label = self.clear_label

        if "label" in self.model_fields_set:
            if self.label is None:
                clear_label = True
            else:
                label_val, label_err = _parse_label(self.label)

                if label_err is None and label_val is None:
                    clear_label = True

        if any(err is not None for err in (anchors_err, style_err, label_err)):
            raise join_validation_errors([anchors_err, style_err, label_err])

        return DrawingChanges(
            anchors=anchors_val,
            style=style_val,
            label=None if clear_label else label_val,
            clear_label=clear_label,
            locked=self.locked,
            visible=self.visible,
        )


class DrawingListQuery(BaseModel):
    """Query parameters for listing drawings of a market product."""

    model_config = ConfigDict(extra="forbid")

    product_id: str
    interval: str | None = None
    page: int | None = None
    limit: int | None = None

    def to_domain(self) -> tuple[ProductId, Interval | None, Pagination]:
        """Validate `product_id`, optional `interval`, and pagination bounds."""
        product_val, product_err = _parse_product(self.product_id)
        interval_val, interval_err = _parse_optional_interval(self.interval)

        page = 1 if self.page is None else self.page
        limit = DEFAULT_DRAWING_PAGE_LIMIT if self.limit is None else self.limit
        page_err: str | None = None

        if page < 1:
            page_err = "page: must be >= 1"
        elif page > MAX_PAGE:
            page_err = f"page: must be <= {MAX_PAGE}"

        limit_err = (
            f"limit: must be between 1 and {MAX_PAGE_SIZE}"
            if not (1 <= limit <= MAX_PAGE_SIZE)
            else None
        )

        if any(err is not None for err in (product_err, interval_err, page_err, limit_err)):
            raise join_validation_errors([product_err, interval_err, page_err, limit_err])
        assert product_val is not None
        return (product_val, interval_val, Pagination(page=page, limit=limit))


class DrawingClearQuery(BaseModel):
    """Query parameters for bulk drawing operations scoped to a product."""

    model_config = ConfigDict(extra="forbid")

    product_id: str

    def to_domain(self) -> ProductId:
        """Validate `product_id`."""
        return ProductId.parse(self.product_id)


class DrawingVisibilityUpdate(BaseModel):
    """Request payload for bulk toggling visibility of a product's drawings."""

    model_config = ConfigDict(extra="forbid")

    visible: bool


class DrawingAnchorRead(BaseModel):
    """Response representation of a drawing anchor."""

    time: int
    price: Decimal

    @field_serializer("price", when_used="json")
    def serialize_decimal(self, value: Decimal) -> str:
        """Serialize anchor price as a fixed-point string in JSON."""
        return format_decimal(value)


class DrawingStyleRead(BaseModel):
    """Response representation of drawing styling."""

    color: str
    line_width: int
    line_style: str
    fill_color: str | None
    fill_opacity: float | None


class DrawingRead(BaseModel):
    """Response representation of a persisted chart drawing."""

    id: str
    product_id: str
    interval: str | None
    tool: str
    anchors: list[DrawingAnchorRead]
    style: DrawingStyleRead
    label: str | None
    locked: bool
    visible: bool
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_domain(cls, drawing: Drawing) -> "DrawingRead":
        """Map a `Drawing` domain entity into its API response DTO."""
        return cls(
            id=drawing.id,
            product_id=drawing.product_id.value,
            interval=drawing.interval.value if drawing.interval is not None else None,
            tool=drawing.tool.value,
            anchors=[
                DrawingAnchorRead(time=anchor.time, price=anchor.price)
                for anchor in drawing.anchors
            ],
            style=DrawingStyleRead(
                color=drawing.style.color,
                line_width=drawing.style.line_width,
                line_style=drawing.style.line_style.value,
                fill_color=drawing.style.fill_color,
                fill_opacity=drawing.style.fill_opacity,
            ),
            label=drawing.label,
            locked=drawing.locked,
            visible=drawing.visible,
            created_at=drawing.created_at,
            updated_at=drawing.updated_at,
        )


class DrawingClearRead(BaseModel):
    """Response representation for bulk drawing deletion."""

    deleted: int


class DrawingVisibilityRead(BaseModel):
    """Response representation for bulk visibility updates."""

    updated: int
    visible: bool


def _parse_product(raw: str) -> tuple[ProductId | None, str | None]:
    try:
        return (ProductId.parse(raw), None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_optional_interval(raw: str | None) -> tuple[Interval | None, str | None]:
    trimmed = strip_to_none(raw)

    if trimmed is None:
        return (None, None)

    try:
        return (Interval.parse(trimmed), None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_tool(raw: str) -> tuple[DrawingTool | None, str | None]:
    try:
        return (DrawingTool.parse(raw), None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_anchors(
    raw_anchors: list[DrawingAnchorPayload],
) -> tuple[list[DrawingAnchor] | None, str | None]:
    if not (MIN_ANCHORS_PER_DRAWING <= len(raw_anchors) <= MAX_ANCHORS_PER_DRAWING):
        return (
            None,
            f"anchors: must contain between {MIN_ANCHORS_PER_DRAWING} "
            f"and {MAX_ANCHORS_PER_DRAWING} entries",
        )
    parsed: list[DrawingAnchor] = []
    errors: list[str] = []

    for idx, entry in enumerate(raw_anchors):
        anchor, err = entry.to_domain(idx)

        if err is not None:
            errors.append(err)
        elif anchor is not None:
            parsed.append(anchor)

    if errors:
        return (None, "; ".join(errors))
    return (parsed, None)


def _parse_hex_color(raw: str, *, field: str) -> tuple[str | None, str | None]:
    try:
        return (HexColor.parse(raw, field=field).value, None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_width(raw: int) -> tuple[int | None, str | None]:
    try:
        return (parse_stroke_width(raw), None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_line_style(raw: str) -> tuple[DrawingLineStyle | None, str | None]:
    try:
        return (DrawingLineStyle.parse(raw), None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_opacity(raw: float | None) -> tuple[float | None, str | None]:
    try:
        return (parse_fill_opacity(raw), None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_label(raw: str | None) -> tuple[str | None, str | None]:
    try:
        return (parse_drawing_label(raw), None)
    except ValidationError as exc:
        return (None, str(exc))
