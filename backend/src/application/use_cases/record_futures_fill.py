"""Use case: record one futures fill idempotently, checking what an adjustment refers to."""

from dataclasses import dataclass

from application.ports.futures_fill_repository import FuturesFillRepository
from domain.entities.futures_fill import FuturesFill, NewFuturesFill
from domain.errors import ConflictError, NotFoundError, ValidationError
from domain.value_objects.trade import TradeType


@dataclass(frozen=True, slots=True)
class RecordedFuturesFill:
    """The stored futures fill and whether this call created it (False for a replay)."""

    fill: FuturesFill
    created: bool


class RecordFuturesFill:
    """Single-operation workflow to add one of your own fills to the futures journal.

    It only stores the fill; nothing is sent to an exchange.
    """

    def __init__(self, repository: FuturesFillRepository) -> None:
        self._repository = repository

    async def execute(self, new_fill: NewFuturesFill) -> RecordedFuturesFill:
        """Store `new_fill`, or return the existing fill when the same trade is replayed.

        Raises ConflictError when the trade id is taken by different trade data, and
        NotFoundError / ValidationError when a REVERSAL or CORRECTION names a fill that
        is missing, belongs to another product, or is itself an adjustment.
        """
        existing = await self._repository.get(new_fill.trade_id)

        if existing is not None:
            return RecordedFuturesFill(fill=_replayed(existing, new_fill), created=False)

        if new_fill.trade_type.is_adjustment:
            await self._check_original(new_fill)
        inserted = await self._repository.insert(new_fill)

        if inserted is not None:
            return RecordedFuturesFill(fill=inserted, created=True)
        # Lost a race with a concurrent insert of the same trade id.
        raced = await self._repository.get(new_fill.trade_id)

        if raced is None:
            raise ConflictError.fill_trade_id_taken(new_fill.trade_id.value)
        return RecordedFuturesFill(fill=_replayed(raced, new_fill), created=False)

    async def _check_original(self, new_fill: NewFuturesFill) -> None:
        original_id = new_fill.original_trade_id

        if original_id is None:
            raise ValidationError("original_trade_id: required for REVERSAL and CORRECTION")
        original = await self._repository.get(original_id)

        if original is None:
            raise NotFoundError.fill_not_found(original_id.value)

        if original.product_id != new_fill.product_id:
            raise ValidationError("original_trade_id: must name a fill of the same product")

        if original.trade_type is not TradeType.FILL:
            raise ValidationError("original_trade_id: must name a FILL, not an adjustment")


def _replayed(existing: FuturesFill, new_fill: NewFuturesFill) -> FuturesFill:

    if existing.same_trade_as(new_fill):
        return existing
    raise ConflictError.fill_trade_id_taken(new_fill.trade_id.value)
