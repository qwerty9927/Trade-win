"""Leverage of a USDⓈ-M futures fill."""

from dataclasses import dataclass

from domain.constants.futures import MAX_LEVERAGE, MIN_LEVERAGE
from domain.errors import ValidationError


@dataclass(frozen=True, slots=True, order=True)
class Leverage:
    """Whole-number leverage multiplier, from `MIN_LEVERAGE` to `MAX_LEVERAGE`."""

    value: int

    @classmethod
    def parse(cls, raw: int) -> "Leverage":
        """Validate `raw` as an integer within the allowed range."""

        if not isinstance(raw, bool) and MIN_LEVERAGE <= raw <= MAX_LEVERAGE:
            return cls(raw)
        raise ValidationError(
            f"leverage: must be a whole number from {MIN_LEVERAGE} to {MAX_LEVERAGE}"
        )
