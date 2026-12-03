"""Trade journal value objects: fill side and type, trade id, and decimal amounts."""

from dataclasses import dataclass
from decimal import Decimal
from enum import StrEnum

from domain.constants.fill import MAX_TRADE_ID_LEN
from domain.errors import ValidationError


class TradeSide(StrEnum):
    """Direction of a fill."""

    BUY = "BUY"
    SELL = "SELL"

    @classmethod
    def parse(cls, raw: str) -> "TradeSide":
        """Parse a case-insensitive side, raising ValidationError when unknown."""
        try:
            return cls(raw.strip().upper())
        except ValueError as exc:
            raise ValidationError("side: must be BUY or SELL") from exc


class TradeType(StrEnum):
    """Coinbase fill `trade_type`: a normal fill, or an adjustment of an earlier fill.

    `REVERSAL` cancels the fill named by `original_trade_id`. `CORRECTION` replaces that
    fill's side, price, size and commission with its own values (keeping its trade time).
    """

    FILL = "FILL"
    REVERSAL = "REVERSAL"
    CORRECTION = "CORRECTION"

    @classmethod
    def parse(cls, raw: str) -> "TradeType":
        """Parse a case-insensitive trade type, raising ValidationError when unknown."""
        try:
            return cls(raw.strip().upper())
        except ValueError as exc:
            raise ValidationError("trade_type: must be FILL, REVERSAL or CORRECTION") from exc

    @property
    def is_adjustment(self) -> bool:
        """Return whether this type adjusts an earlier fill."""
        return self is not TradeType.FILL


@dataclass(frozen=True, slots=True, order=True)
class TradeId:
    """Exchange or user supplied fill identifier; unique across the journal."""

    value: str

    @classmethod
    def parse(cls, raw: str, field: str = "trade_id") -> "TradeId":
        """Trim and validate a 1-128 character id without whitespace or control characters."""
        trade_id = raw.strip()

        if 1 <= len(trade_id) <= MAX_TRADE_ID_LEN and all(
            ch.isprintable() and not ch.isspace() for ch in trade_id
        ):
            return cls(trade_id)
        raise ValidationError(
            f"{field}: must be 1-{MAX_TRADE_ID_LEN} printable characters without spaces"
        )

    def __str__(self) -> str:
        return self.value


def parse_positive_decimal(value: Decimal, field: str) -> Decimal:
    """Return `value` when it is finite and > 0, else raise ValidationError."""

    if value.is_finite() and value > 0:
        return value
    raise ValidationError(f"{field}: must be a finite decimal greater than 0")


def parse_non_negative_decimal(value: Decimal, field: str) -> Decimal:
    """Return `value` when it is finite and >= 0 (normalizing `-0`), else raise."""

    if value.is_finite() and value >= 0:
        return abs(value)
    raise ValidationError(f"{field}: must be a finite decimal >= 0")
