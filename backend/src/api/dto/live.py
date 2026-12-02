"""Live market WebSocket message schemas (server → browser). Decimals travel as strings."""

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, field_serializer

from application.ports.market_feed import FeedEvent, FeedState, FeedStatus, TickerEvent, TradeEvent
from domain.entities.market import Ticker
from shared.helpers import format_decimal


class StatusMessage(BaseModel):
    """Upstream link state: `connecting`, `live` or `reconnecting`."""

    type: Literal["status"] = "status"
    state: FeedState


class LaggedMessage(BaseModel):
    """The viewer fell behind and missed events; it should reload history."""

    type: Literal["lagged"] = "lagged"


class TradeMessage(BaseModel):
    """One executed trade (`side` is the maker's side)."""

    type: Literal["trade"] = "trade"
    product_id: str
    trade_id: int
    time: datetime
    price: Decimal
    size: Decimal
    side: str

    @field_serializer("price", "size", when_used="json")
    def serialize_decimal(self, value: Decimal) -> str:
        """Serialize decimals as fixed-point strings."""
        return format_decimal(value)


class TickerMessage(BaseModel):
    """Latest price with rolling 24h figures."""

    type: Literal["ticker"] = "ticker"
    product_id: str
    time: datetime
    price: Decimal
    open_24h: Decimal
    high_24h: Decimal
    low_24h: Decimal
    volume_24h: Decimal

    @classmethod
    def from_domain(cls, ticker: Ticker) -> "TickerMessage":
        """Map a `Ticker` to its wire message."""
        return cls(
            product_id=ticker.product_id.value,
            time=ticker.time,
            price=ticker.price,
            open_24h=ticker.open_24h,
            high_24h=ticker.high_24h,
            low_24h=ticker.low_24h,
            volume_24h=ticker.volume_24h,
        )

    @field_serializer("price", "open_24h", "high_24h", "low_24h", "volume_24h", when_used="json")
    def serialize_decimal(self, value: Decimal) -> str:
        """Serialize decimals as fixed-point strings."""
        return format_decimal(value)


type LiveMessage = StatusMessage | LaggedMessage | TradeMessage | TickerMessage


def to_message(event: FeedEvent) -> LiveMessage:
    """Map a feed event to the message sent to browsers."""
    match event:
        case FeedStatus(state=state):
            return StatusMessage(state=state)
        case TickerEvent(ticker=ticker):
            return TickerMessage.from_domain(ticker)
        case TradeEvent(trade=trade):
            return TradeMessage(
                product_id=trade.product_id.value,
                trade_id=trade.trade_id,
                time=trade.time,
                price=trade.price,
                size=trade.size,
                side=trade.side,
            )
