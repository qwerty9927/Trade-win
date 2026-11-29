"""Health check response schema."""

from typing import Literal

from pydantic import BaseModel


class HealthStatus(BaseModel):
    """Health check payload reporting API and database status."""

    status: Literal["ok", "degraded"]
    database: Literal["up", "down"]
