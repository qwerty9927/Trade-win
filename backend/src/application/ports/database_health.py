"""Port for checking storage reachability (used by the health endpoint)."""

from typing import Protocol


class DatabaseHealth(Protocol):
    """Contract for database liveness probes."""

    async def ping(self) -> bool:
        """Return True when the database responds to a health ping."""
        ...
