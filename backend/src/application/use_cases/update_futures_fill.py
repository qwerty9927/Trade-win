"""Use case: edit a futures fill's take profit / stop loss and chart visibility."""

from application.ports.futures_fill_repository import FuturesFillRepository
from domain.entities.futures_fill import FuturesFill, FuturesFillChanges, FuturesFillPatch
from domain.errors import NotFoundError, ValidationError
from domain.value_objects.exit_levels import ExitLevels
from domain.value_objects.trade import TradeId, TradeType


class UpdateFuturesFill:
    """Single-operation workflow to change a fill's display settings, never its trade data."""

    def __init__(self, repository: FuturesFillRepository) -> None:
        self._repository = repository

    async def execute(self, trade_id: TradeId, changes: FuturesFillChanges) -> FuturesFill:
        """Check `changes` against the stored fill and save them.

        Raises NotFoundError for an unknown trade id, and ValidationError when the fill is
        a REVERSAL / CORRECTION or the exit levels sit on the wrong side of its price.
        """
        fill = await self._repository.get(trade_id)

        if fill is None:
            raise NotFoundError.fill_not_found(trade_id.value)

        if changes.is_empty():
            return fill

        if fill.trade_type is not TradeType.FILL:
            raise ValidationError("trade_id: only a FILL can be edited, not an adjustment")
        updated = await self._repository.update(trade_id, _patch_for(fill, changes))

        if updated is None:
            raise NotFoundError.fill_not_found(trade_id.value)
        return updated


def _patch_for(fill: FuturesFill, changes: FuturesFillChanges) -> FuturesFillPatch:

    if changes.clear_exit_levels:
        return FuturesFillPatch(
            set_exit_levels=True, exit_levels=None, show_on_chart=changes.show_on_chart
        )
    has_levels = changes.take_profit is not None or changes.stop_loss is not None
    levels = (
        ExitLevels.parse(fill.side, fill.price, changes.take_profit, changes.stop_loss)
        if has_levels
        else None
    )
    return FuturesFillPatch(
        set_exit_levels=has_levels, exit_levels=levels, show_on_chart=changes.show_on_chart
    )
