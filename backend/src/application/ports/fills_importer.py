"""Port for a future fills importer (e.g. Coinbase Advanced Trade `list fills`).

Not implemented yet: importing needs an exchange API key with `view` permission,
kept in an env var. An adapter maps each exchange fill to `NewFill` (string decimals
straight into `Decimal`, `trade_type` kept as is) and the caller records every fill
with `RecordFill`, which is idempotent on `trade_id`, so re-imports add no duplicates.
"""

from dataclasses import dataclass
from typing import Protocol

from domain.entities.fill import NewFill


@dataclass(frozen=True, slots=True)
class FillPage:
    """One page of imported fills and the cursor for the next page (None when done)."""

    fills: list[NewFill]
    next_cursor: str | None


class FillsImporter(Protocol):
    """Contract for reading the account's own fills from an exchange, page by page."""

    async def fetch_page(self, cursor: str | None) -> FillPage:
        """Fetch the page after `cursor` (None for the first page)."""
        ...
