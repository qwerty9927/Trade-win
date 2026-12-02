"""MongoDB connection and health check."""

import logging

from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import PyMongoError

from config.settings import Settings

logger = logging.getLogger(__name__)

APP_NAME = "tradewin-backend"


class MongoHealth:
    """MongoDB implementation of the `DatabaseHealth` port."""

    def __init__(self, db: AsyncDatabase[dict[str, object]]) -> None:
        self._db = db

    async def ping(self) -> bool:
        """Run a lightweight ping command, returning False on driver error."""

        try:
            await self._db.command("ping")
        except PyMongoError as exc:
            logger.warning("MongoDB ping failed: %s", exc)
            return False
        return True


def create_client(settings: Settings) -> AsyncMongoClient[dict[str, object]]:
    """Create a lazily-connecting MongoDB client without network I/O until first use."""
    return AsyncMongoClient(
        settings.mongodb_url,
        tz_aware=True,
        serverSelectionTimeoutMS=settings.mongodb_server_selection_timeout_ms,
        appname=APP_NAME,
    )


def get_database(
    client: AsyncMongoClient[dict[str, object]],
    settings: Settings,
) -> AsyncDatabase[dict[str, object]]:
    """Return the configured MongoDB database handle."""
    return client.get_database(settings.mongodb_db_name)
