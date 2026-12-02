"""Watchlist name value object: trimmed, 1-64 printable characters."""

from dataclasses import dataclass

from domain.constants.watchlist import MAX_NAME_LEN
from domain.errors import ValidationError


@dataclass(frozen=True, slots=True)
class WatchlistName:
    """Validated watchlist name."""

    value: str

    @classmethod
    def parse(cls, raw: str) -> "WatchlistName":
        """Trim and validate a watchlist name without non-printable characters."""
        name = raw.strip()

        if 1 <= len(name) <= MAX_NAME_LEN and not _has_control_chars(name):
            return cls(name)
        raise ValidationError(f"name: must be 1-{MAX_NAME_LEN} characters")

    def __str__(self) -> str:
        return self.value


def _has_control_chars(text: str) -> bool:
    return any(not ch.isprintable() for ch in text)
