"""Health check HTTP handler."""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.responses import JSONResponse

from api.dto.health import HealthStatus
from api.state import get_database_health
from application.ports.database_health import DatabaseHealth
from shared.response import ApiResponse

_DatabaseHealthDep = Annotated[DatabaseHealth, Depends(get_database_health)]

router = APIRouter(tags=["health"])


@router.get("/health", response_model=ApiResponse[HealthStatus])
async def health(
    database_health: _DatabaseHealthDep,
) -> ApiResponse[HealthStatus] | JSONResponse:
    """Report application and database reachability."""

    if await database_health.ping():
        return ApiResponse.ok(HealthStatus(status="ok", database="up"))

    body = ApiResponse(
        success=False,
        data=HealthStatus(status="degraded", database="down"),
        error="Database unreachable",
        meta=None,
    )
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content=body.model_dump(mode="json"),
    )
