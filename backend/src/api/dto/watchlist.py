"""Watchlist request/response schemas and their validation into domain inputs."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from api.dto.common import join_validation_errors
from domain.entities.watchlist import NewWatchlist, Watchlist, WatchlistChanges
from domain.errors import ValidationError
from domain.value_objects.symbol import parse_symbols
from domain.value_objects.watchlist_name import WatchlistName
from shared.pagination import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE,
    MAX_PAGE_SIZE,
    Pagination,
)


class WatchlistCreate(BaseModel):
    """Request payload for creating a watchlist."""

    model_config = ConfigDict(extra="forbid")

    name: str
    symbols: list[str] = Field(default_factory=list)

    def to_domain(self) -> NewWatchlist:
        """Validate all fields and convert into `NewWatchlist`."""
        name_value, name_err = _parse_name(self.name)
        symbols_value, symbols_err = _parse_symbols(self.symbols)

        if name_value is not None and symbols_value is not None:
            return NewWatchlist(name=name_value, symbols=symbols_value)
        raise join_validation_errors([name_err, symbols_err])


class WatchlistUpdate(BaseModel):
    """Request payload for partially updating a watchlist."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    symbols: list[str] | None = None

    def to_domain(self) -> WatchlistChanges:
        """Validate present fields and convert into `WatchlistChanges`."""
        name_value: str | None = None
        name_err: str | None = None

        if self.name is not None:
            name_value, name_err = _parse_name(self.name)

        symbols_value: list[str] | None = None
        symbols_err: str | None = None

        if self.symbols is not None:
            symbols_value, symbols_err = _parse_symbols(self.symbols)

        if name_err is not None or symbols_err is not None:
            raise join_validation_errors([name_err, symbols_err])
        return WatchlistChanges(name=name_value, symbols=symbols_value)


class PageQuery(BaseModel):
    """Query parameters for paginated list endpoints."""

    model_config = ConfigDict(extra="forbid")

    page: int | None = None
    limit: int | None = None

    def to_domain(self) -> Pagination:
        """Validate page/limit bounds and convert into `Pagination`."""
        page = 1 if self.page is None else self.page
        limit = DEFAULT_PAGE_SIZE if self.limit is None else self.limit
        page_err: str | None = None

        if page < 1:
            page_err = "page: must be >= 1"
        elif page > MAX_PAGE:
            page_err = f"page: must be <= {MAX_PAGE}"

        limit_err = (
            f"limit: must be between 1 and {MAX_PAGE_SIZE}"
            if not (1 <= limit <= MAX_PAGE_SIZE)
            else None
        )

        if page_err is not None or limit_err is not None:
            raise join_validation_errors([page_err, limit_err])
        return Pagination(page=page, limit=limit)


class WatchlistRead(BaseModel):
    """Response representation of a watchlist."""

    id: str
    name: str
    symbols: list[str]
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_domain(cls, watchlist: Watchlist) -> "WatchlistRead":
        """Map a `Watchlist` domain entity into its API response DTO."""
        return cls(
            id=watchlist.id,
            name=watchlist.name,
            symbols=list(watchlist.symbols),
            created_at=watchlist.created_at,
            updated_at=watchlist.updated_at,
        )


def _parse_name(raw: str) -> tuple[str | None, str | None]:
    try:
        return (WatchlistName.parse(raw).value, None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_symbols(raw: list[str]) -> tuple[list[str] | None, str | None]:
    try:
        return (parse_symbols(raw), None)
    except ValidationError as exc:
        return (None, str(exc))
