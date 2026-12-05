"""Take profit and stop loss you planned for one of your futures fills."""

from dataclasses import dataclass
from decimal import Decimal

from domain.errors import ValidationError
from domain.value_objects.trade import TradeSide, parse_positive_decimal


@dataclass(frozen=True, slots=True)
class ExitLevels:
    """Both exit prices of a fill, in its quote currency. Plans only; nothing is sent anywhere."""

    take_profit: Decimal
    stop_loss: Decimal

    @classmethod
    def parse(
        cls,
        side: TradeSide,
        price: Decimal,
        take_profit: Decimal | None,
        stop_loss: Decimal | None,
    ) -> "ExitLevels | None":
        """Return the levels, None when both are absent, or raise ValidationError.

        A BUY needs `stop_loss < price < take_profit`; a SELL needs the reverse.
        """

        if take_profit is None and stop_loss is None:
            return None

        if take_profit is None or stop_loss is None:
            raise ValidationError("take_profit: set both take_profit and stop_loss, or neither")
        target = parse_positive_decimal(take_profit, "take_profit")
        stop = parse_positive_decimal(stop_loss, "stop_loss")
        problems = _side_problems(side, price, target, stop)

        if problems:
            raise ValidationError("; ".join(problems))
        return cls(take_profit=target, stop_loss=stop)


def _side_problems(side: TradeSide, price: Decimal, target: Decimal, stop: Decimal) -> list[str]:
    above, below = ("above", "below") if side is TradeSide.BUY else ("below", "above")
    target_ok = target > price if side is TradeSide.BUY else target < price
    stop_ok = stop < price if side is TradeSide.BUY else stop > price
    problems = []

    if not target_ok:
        problems.append(f"take_profit: must be {above} the price for a {side.value}")

    if not stop_ok:
        problems.append(f"stop_loss: must be {below} the price for a {side.value}")
    return problems
