"""Persistence port for watchlists."""

from typing import Protocol

from domain.entities.watchlist import NewWatchlist, Watchlist, WatchlistChanges


class WatchlistRepository(Protocol):
    """Contract for storing and querying watchlist aggregates."""

    async def list_page(self, skip: int, limit: int) -> tuple[list[Watchlist], int]:
        """Return `(items, total)` ordered newest first."""
        ...

    async def get(self, watchlist_id: str) -> Watchlist | None:
        """Return the matching watchlist, or None if not found."""
        ...

    async def create(self, new: NewWatchlist) -> Watchlist:
        """Persist a new watchlist; raises ConflictError if name is taken."""
        ...

    async def update(self, watchlist_id: str, changes: WatchlistChanges) -> Watchlist | None:
        """Apply partial changes; returns None if not found, raises ConflictError on duplicate."""
        ...

    async def delete(self, watchlist_id: str) -> bool:
        """Delete a watchlist; return True when a record was removed."""
        ...

    async def distinct_symbols(self) -> list[str]:
        """Return every symbol in any watchlist, once each, sorted."""
        ...
