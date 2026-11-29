"""Infrastructure layer: adapters implementing application ports."""

from infrastructure.database import (
    WATCHLIST_COLLECTION,
    MongoHealth,
    create_client,
    ensure_indexes,
    get_database,
)
from infrastructure.external import CoinbaseClient
from infrastructure.repositories import MongoWatchlistRepository

__all__ = [
    "WATCHLIST_COLLECTION",
    "CoinbaseClient",
    "MongoHealth",
    "MongoWatchlistRepository",
    "create_client",
    "ensure_indexes",
    "get_database",
]
