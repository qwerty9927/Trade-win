"""Use case: create a chart drawing from validated input."""

from application.ports.drawing_repository import DrawingRepository
from domain.entities.drawing import Drawing, NewDrawing


class CreateDrawing:
    """Single-operation workflow to persist a new drawing."""

    def __init__(self, repository: DrawingRepository) -> None:
        self._repository = repository

    async def execute(self, new_drawing: NewDrawing) -> Drawing:
        """Persist `new_drawing` and return the created aggregate."""
        return await self._repository.create(new_drawing)
