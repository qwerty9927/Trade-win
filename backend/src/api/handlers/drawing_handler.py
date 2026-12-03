"""Thin HTTP layer for chart drawings; logic lives in `DrawingService` and `CreateDrawing`."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from api.dto.drawing import (
    DrawingClearQuery,
    DrawingClearRead,
    DrawingCreate,
    DrawingListQuery,
    DrawingRead,
    DrawingUpdate,
    DrawingVisibilityRead,
    DrawingVisibilityUpdate,
)
from api.state import get_create_drawing, get_drawing_service
from application.services.drawing_service import DrawingService
from application.use_cases.create_drawing import CreateDrawing
from shared.response import ApiResponse, PageMeta

_DrawingListQueryDep = Annotated[DrawingListQuery, Query()]
_DrawingClearQueryDep = Annotated[DrawingClearQuery, Query()]
_DrawingServiceDep = Annotated[DrawingService, Depends(get_drawing_service)]
_CreateDrawingDep = Annotated[CreateDrawing, Depends(get_create_drawing)]

router = APIRouter(prefix="/drawings", tags=["drawings"])


@router.get("", response_model=ApiResponse[list[DrawingRead]])
async def list_drawings(
    query: _DrawingListQueryDep,
    service: _DrawingServiceDep,
) -> ApiResponse[list[DrawingRead]]:
    """Return a paginated list of drawings for `product_id`, ordered newest first."""
    product_id, interval, pagination = query.to_domain()
    items, total = await service.list_for_product(product_id, interval, pagination)
    meta = PageMeta(total=total, page=pagination.page, limit=pagination.limit)
    return ApiResponse.ok_with_meta(
        [DrawingRead.from_domain(item) for item in items],
        meta,
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ApiResponse[DrawingRead])
async def create_drawing(
    payload: DrawingCreate,
    use_case: _CreateDrawingDep,
) -> ApiResponse[DrawingRead]:
    """Persist a new chart drawing."""
    created = await use_case.execute(payload.to_domain())
    return ApiResponse.ok(DrawingRead.from_domain(created))


@router.delete("", response_model=ApiResponse[DrawingClearRead])
async def clear_drawings(
    query: _DrawingClearQueryDep,
    service: _DrawingServiceDep,
) -> ApiResponse[DrawingClearRead]:
    """Delete all drawings for `product_id`."""
    deleted = await service.delete_for_product(query.to_domain())
    return ApiResponse.ok(DrawingClearRead(deleted=deleted))


@router.patch("", response_model=ApiResponse[DrawingVisibilityRead])
async def set_drawings_visibility(
    query: _DrawingClearQueryDep,
    payload: DrawingVisibilityUpdate,
    service: _DrawingServiceDep,
) -> ApiResponse[DrawingVisibilityRead]:
    """Show or hide all drawings for `product_id`."""
    updated = await service.set_visibility_for_product(query.to_domain(), payload.visible)
    return ApiResponse.ok(DrawingVisibilityRead(updated=updated, visible=payload.visible))


@router.get("/{drawing_id}", response_model=ApiResponse[DrawingRead])
async def get_drawing(
    drawing_id: str,
    service: _DrawingServiceDep,
) -> ApiResponse[DrawingRead]:
    """Fetch a single drawing by id."""
    drawing = await service.get(drawing_id)
    return ApiResponse.ok(DrawingRead.from_domain(drawing))


@router.patch("/{drawing_id}", response_model=ApiResponse[DrawingRead])
async def update_drawing(
    drawing_id: str,
    payload: DrawingUpdate,
    service: _DrawingServiceDep,
) -> ApiResponse[DrawingRead]:
    """Partially update a chart drawing."""
    updated = await service.update(drawing_id, payload.to_domain())
    return ApiResponse.ok(DrawingRead.from_domain(updated))


@router.delete("/{drawing_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_drawing(
    drawing_id: str,
    service: _DrawingServiceDep,
) -> Response:
    """Delete a drawing by id."""
    await service.delete(drawing_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
