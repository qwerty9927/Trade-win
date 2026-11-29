"""Use case: create a watchlist from validated input."""

from application.ports.watchlist_repository import WatchlistRepository
from domain.entities.watchlist import NewWatchlist, Watchlist


class CreateWatchlist:
    """Single-operation workflow to persist a new watchlist."""

    def __init__(self, repository: WatchlistRepository) -> None:
        self._repository = repository

    async def execute(self, new_watchlist: NewWatchlist) -> Watchlist:
        """Persist `new_watchlist`; raises ConflictError when the name is already taken."""
        return await self._repository.create(new_watchlist)
