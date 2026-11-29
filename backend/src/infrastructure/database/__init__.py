"""Database adapters."""

from infrastructure.database.mongo import (
    WATCHLIST_COLLECTION,
    MongoHealth,
    create_client,
    ensure_indexes,
    get_database,
)

__all__ = [
    "WATCHLIST_COLLECTION",
    "MongoHealth",
    "create_client",
    "ensure_indexes",
    "get_database",
]
