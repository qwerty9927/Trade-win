"""Shared DTO helpers for multi-field validation and decimal serialization."""

from collections.abc import Callable, Sequence
from decimal import Decimal

from pydantic import BaseModel, field_serializer

from domain.errors import ValidationError
from shared.helpers import format_decimal


class DecimalModel(BaseModel):
    """Serializes every `Decimal` field as a fixed-point string in JSON."""

    @field_serializer("*", when_used="json")
    def _serialize(self, value: object) -> object:
        return format_decimal(value) if isinstance(value, Decimal) else value


def join_validation_errors(errors: Sequence[str | None]) -> ValidationError:
    """Combine all non-empty field validation messages into one ValidationError."""
    messages = [err for err in errors if err is not None]
    return ValidationError("; ".join(messages))


def attempt_parse[T](parse: Callable[[], T]) -> tuple[T | None, str | None]:
    """Run `parse`, returning `(value, None)` or `(None, message)` on ValidationError."""
    try:
        return (parse(), None)
    except ValidationError as exc:
        return (None, str(exc))
