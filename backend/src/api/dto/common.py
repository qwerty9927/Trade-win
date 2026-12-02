"""Shared DTO helpers for multi-field validation."""

from collections.abc import Sequence

from domain.errors import ValidationError


def join_validation_errors(errors: Sequence[str | None]) -> ValidationError:
    """Combine all non-empty field validation messages into one ValidationError."""
    messages = [err for err in errors if err is not None]
    return ValidationError("; ".join(messages))
