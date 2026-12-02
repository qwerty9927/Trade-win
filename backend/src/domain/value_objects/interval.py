"""Candle interval value object limited to provider-supported granularities."""

from enum import StrEnum

from domain.errors import ValidationError

_INTERVAL_SECONDS: dict[str, int] = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3_600,
    "6h": 21_600,
    "1d": 86_400,
}


class Interval(StrEnum):
    """Supported candle interval granularities."""

    M1 = "1m"
    M5 = "5m"
    M15 = "15m"
    H1 = "1h"
    H6 = "6h"
    D1 = "1d"

    @classmethod
    def default(cls) -> "Interval":
        """Return the default candle interval (`1h`)."""
        return cls.H1

    @classmethod
    def parse(cls, raw: str) -> "Interval":
        """Parse an interval case-insensitively (e.g. `1m`, `1H`)."""
        trimmed = raw.strip()

        if trimmed.isascii():
            wanted = trimmed.lower()

            for member in cls:
                if member.value == wanted:
                    return member
        allowed = ", ".join(member.value for member in cls)
        raise ValidationError(f"interval: must be one of {allowed}")

    @property
    def seconds(self) -> int:
        """Return the bucket duration in whole seconds."""
        return _INTERVAL_SECONDS[self.value]
