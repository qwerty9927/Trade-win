"""Shared response envelope `{success, data, error, meta}`."""

from pydantic import BaseModel


class PageMeta(BaseModel):
    """Pagination metadata included on paged responses."""

    total: int
    page: int
    limit: int


class ApiResponse[T](BaseModel):
    """Standard JSON response envelope shared across all endpoints."""

    success: bool
    data: T | None = None
    error: str | None = None
    meta: PageMeta | None = None

    @classmethod
    def ok(cls, data: T) -> "ApiResponse[T]":
        """Build a successful envelope wrapping `data`."""
        return cls(success=True, data=data, error=None, meta=None)

    @classmethod
    def ok_with_meta(cls, data: T, meta: PageMeta) -> "ApiResponse[T]":
        """Build a successful envelope wrapping `data` and pagination `meta`."""
        return cls(success=True, data=data, error=None, meta=meta)

    @staticmethod
    def fail(message: str) -> "ApiResponse[None]":
        """Build a failure envelope carrying a client-safe error message."""
        return ApiResponse[None](success=False, data=None, error=message, meta=None)
