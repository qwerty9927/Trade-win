"""Market data domain types: tradable markets, candles, and 24h statistics."""

from dataclasses import dataclass
from datetime import datetime
from decimal import ROUND_HALF_EVEN, Decimal, localcontext

from domain.constants.market import PERCENT_CALC_PRECISION, PERCENT_PRECISION
from domain.value_objects.product_id import ProductId


@dataclass(frozen=True, slots=True)
class Market:
    """Tradable spot market pair."""

    id: ProductId
    base_name: str
    quote_name: str
    price_increment: Decimal

    def description(self) -> str:
        """Return display description such as `'Bitcoin / United States Dollar'`."""
        return f"{self.base_name} / {self.quote_name}"


@dataclass(frozen=True, slots=True)
class MarketQuery:
    """Normalized market filter (`quote` uppercase, `text` lowercase)."""

    quote: str | None = None
    text: str | None = None

    def matches(self, market: Market) -> bool:
        """Return True when `market` matches all present query filters."""
        quote_ok = self.quote is None or market.id.quote == self.quote
        text_ok = (
            self.text is None
            or self.text in market.id.value.lower()
            or self.text in market.base_name.lower()
        )
        return quote_ok and text_ok

    def rank(self, market: Market) -> tuple[bool, str]:
        """Sort key placing exact base-currency matches first, then ascending id."""
        exact = self.text is not None and market.id.base.lower() == self.text
        return (not exact, market.id.value)


@dataclass(frozen=True, slots=True)
class Candle:
    """OHLCV candle bucket."""

    time: datetime
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: Decimal


@dataclass(frozen=True, slots=True)
class Trade:
    """One executed trade. `side` is the maker order's side, as the exchange reports it."""

    product_id: ProductId
    trade_id: int
    time: datetime
    price: Decimal
    size: Decimal
    side: str


@dataclass(frozen=True, slots=True)
class Ticker:
    """Latest price plus rolling 24h figures, pushed on every trade."""

    product_id: ProductId
    price: Decimal
    open_24h: Decimal
    high_24h: Decimal
    low_24h: Decimal
    volume_24h: Decimal
    time: datetime


@dataclass(frozen=True, slots=True)
class MarketStats:
    """Rolling 24h statistics for one market."""

    open: Decimal
    high: Decimal
    low: Decimal
    last: Decimal
    volume: Decimal

    def change(self) -> Decimal:
        """Return absolute 24h price change (`last - open`)."""
        return self.last - self.open

    def change_percent(self) -> Decimal:
        """Percent change over 24h rounded to 2 dp; zero when opening price is zero."""

        if self.open.is_zero():
            return Decimal("0")

        with localcontext() as ctx:
            ctx.prec = PERCENT_CALC_PRECISION
            ratio = (self.change() / self.open) * Decimal("100")
            return ratio.quantize(PERCENT_PRECISION, rounding=ROUND_HALF_EVEN)
