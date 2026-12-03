"""P&L calculation settings: cost-basis method and fee treatment."""

from enum import StrEnum

from domain.errors import ValidationError


class CostBasisMethod(StrEnum):
    """Which units a sell is matched against.

    `FIFO` consumes the oldest open lots first. `AVERAGE` matches every sell at the
    running average cost of the whole position (sells do not change the average).
    """

    FIFO = "fifo"
    AVERAGE = "average"

    @classmethod
    def parse(cls, raw: str) -> "CostBasisMethod":
        """Parse a case-insensitive method, raising ValidationError when unknown."""
        try:
            return cls(raw.strip().lower())
        except ValueError as exc:
            raise ValidationError("method: must be fifo or average") from exc


class FeeMode(StrEnum):
    """Where commissions go.

    `IN_BASIS` (Coinbase consumer style): buy fees raise the lot's cost and sell fees
    lower the proceeds. `REALIZED` (Kraken style): fees stay out of cost basis and every
    fee is booked as a realized loss when the fill happens. Total P&L is the same.
    """

    IN_BASIS = "in_basis"
    REALIZED = "realized"

    @classmethod
    def parse(cls, raw: str) -> "FeeMode":
        """Parse a case-insensitive fee mode, raising ValidationError when unknown."""
        try:
            return cls(raw.strip().lower())
        except ValueError as exc:
            raise ValidationError("fee_mode: must be in_basis or realized") from exc
