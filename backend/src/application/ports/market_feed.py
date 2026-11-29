"""Port for a streaming market data feed (e.g. the Coinbase Exchange WebSocket)."""

from collections.abc import AsyncIterator
from dataclasses import dataclass
from enum import StrEnum
from typing import Protocol

from domain.entities.market import Ticker, Trade
from domain.value_objects.product_id import ProductId


class FeedState(StrEnum):
    """Upstream connection state reported to viewers."""

    CONNECTING = "connecting"
    LIVE = "live"
    RECONNECTING = "reconnecting"


@dataclass(frozen=True, slots=True)
class TradeEvent:
    """A trade executed on one market."""

    trade: Trade


@dataclass(frozen=True, slots=True)
class TickerEvent:
    """A ticker update for one market."""

    ticker: Ticker


@dataclass(frozen=True, slots=True)
class FeedStatus:
    """The upstream connection went live or started reconnecting."""

    state: FeedState


type FeedEvent = TradeEvent | TickerEvent | FeedStatus


class MarketFeed(Protocol):
    """Contract for a single upstream stream multiplexing many markets."""

    def set_products(self, products: frozenset[ProductId]) -> None:
        """Replace the set of streamed markets; the feed subscribes/unsubscribes to match."""
        ...

    def events(self) -> AsyncIterator[FeedEvent]:
        """Yield events until the feed is closed. Only one consumer is supported."""
        ...

    async def aclose(self) -> None:
        """Stop streaming and release the connection."""
        ...
