"""Market symbol value object (e.g. `BTCUSD`, `BITSTAMP:BTCUSD`) and list rules."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from domain.constants.watchlist import MAX_SYMBOL_LEN, MAX_SYMBOLS, SYMBOL_PUNCTUATION
from domain.errors import ValidationError


@dataclass(frozen=True, slots=True)
class Symbol:
    """Validated, normalized market symbol."""

    value: str

    @classmethod
    def parse(cls, raw: str) -> "Symbol | None":
        """Trim and uppercase; return None unless 1-32 chars of A-Z, 0-9, or `:._-`."""
        trimmed = raw.strip()

        if not trimmed.isascii():
            return None
        symbol = trimmed.upper()

        if _is_valid_symbol(symbol):
            return cls(symbol)
        return None

    def __str__(self) -> str:
        return self.value


def parse_symbols(raw: Sequence[str]) -> list[str]:
    """Validate and deduplicate a symbol list, preserving first-seen order."""

    if len(raw) > MAX_SYMBOLS:
        raise ValidationError(f"symbols: at most {MAX_SYMBOLS} allowed")

    parsed: list[str] = []

    for index, value in enumerate(raw):
        symbol = Symbol.parse(value)

        if symbol is None:
            raise ValidationError(
                f"symbols.{index}: must be 1-{MAX_SYMBOL_LEN} chars of A-Z, 0-9 or : . _ -"
            )
        parsed.append(symbol.value)
    return _dedupe(parsed)


def _is_valid_symbol(symbol: str) -> bool:
    return 1 <= len(symbol) <= MAX_SYMBOL_LEN and all(
        ch.isalnum() or ch in SYMBOL_PUNCTUATION for ch in symbol
    )


def _dedupe(symbols: Iterable[str]) -> list[str]:
    return list(dict.fromkeys(symbols))
