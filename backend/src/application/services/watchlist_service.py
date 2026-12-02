"""Watchlist business logic depending only on the repository port."""

from application.ports.watchlist_repository import WatchlistRepository
from domain.entities.watchlist import Watchlist, WatchlistChanges
from domain.errors import NotFoundError
from shared.pagination import Pagination


class WatchlistService:
    """Orchestrates watchlist queries, updates, and deletion."""

    def __init__(self, repository: WatchlistRepository) -> None:
        self._repository = repository

    async def list_page(self, pagination: Pagination) -> tuple[list[Watchlist], int]:
        """Return one page of watchlists and the total count."""
        return await self._repository.list_page(pagination.skip(), pagination.limit)

    async def get(self, watchlist_id: str) -> Watchlist:
        """Fetch a watchlist by id or raise NotFoundError."""
        watchlist = await self._repository.get(watchlist_id)

        if watchlist is None:
            raise NotFoundError.watchlist_not_found(watchlist_id)
        return watchlist

    async def update(self, watchlist_id: str, changes: WatchlistChanges) -> Watchlist:
        """Apply partial updates, returning the existing watchlist if changes are empty."""

        if changes.is_empty():
            return await self.get(watchlist_id)
        updated = await self._repository.update(watchlist_id, changes)

        if updated is None:
            raise NotFoundError.watchlist_not_found(watchlist_id)
        return updated

    async def delete(self, watchlist_id: str) -> None:
        """Delete a watchlist or raise NotFoundError if absent."""
        deleted = await self._repository.delete(watchlist_id)

        if not deleted:
            raise NotFoundError.watchlist_not_found(watchlist_id)
