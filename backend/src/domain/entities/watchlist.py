"""Watchlist domain types. Inputs (`NewWatchlist`, `WatchlistChanges`) are pre-validated."""

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True, slots=True)
class Watchlist:
    """Persisted watchlist aggregate."""

    id: str
    name: str
    symbols: list[str]
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class NewWatchlist:
    """Validated input for creating a watchlist."""

    name: str
    symbols: list[str]


@dataclass(frozen=True, slots=True)
class WatchlistChanges:
    """Validated partial update payload for a watchlist."""

    name: str | None = None
    symbols: list[str] | None = None

    def is_empty(self) -> bool:
        """Return True when no fields are scheduled for modification."""
        return self.name is None and self.symbols is None
