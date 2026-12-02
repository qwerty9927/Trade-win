"""Maps domain, infrastructure, and FastAPI errors to HTTP status + `ApiResponse`."""

import logging
from collections.abc import Mapping, Sequence
from http import HTTPStatus

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError as PydanticValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from domain.errors import ConflictError, DomainError, NotFoundError
from shared.errors import DatabaseError, UpstreamError
from shared.response import ApiResponse

logger = logging.getLogger(__name__)

_FASTAPI_LOC_SOURCES = frozenset({"body", "query", "path", "header", "cookie"})


class _ResponseStartTracker:
    """Tracks whether an ASGI response start message has already been sent."""

    def __init__(self, send: Send) -> None:
        self._send = send
        self.started = False

    async def __call__(self, message: Message) -> None:
        if message["type"] == "http.response.start":
            self.started = True
        await self._send(message)


class UnhandledErrorMiddleware:
    """Catch unexpected errors inside CORSMiddleware so 500s still carry CORS headers."""

    def __init__(self, app: ASGIApp) -> None:
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        tracker = _ResponseStartTracker(send)

        try:
            await self._app(scope, receive, tracker)
        except Exception:
            logger.exception("unhandled server error")

            if tracker.started:
                raise
            response = _fail_response(
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                "Internal server error",
            )
            await response(scope, receive, send)


def register_exception_handlers(app: FastAPI) -> None:
    """Register enveloped exception handlers for all application and framework errors."""
    app.add_exception_handler(DomainError, _handle_domain_error)
    app.add_exception_handler(DatabaseError, _handle_database_error)
    app.add_exception_handler(UpstreamError, _handle_upstream_error)
    app.add_exception_handler(RequestValidationError, _handle_request_validation_error)
    app.add_exception_handler(PydanticValidationError, _handle_pydantic_validation_error)
    app.add_exception_handler(StarletteHTTPException, _handle_http_exception)


async def _handle_domain_error(_request: Request, exc: Exception) -> JSONResponse:
    if isinstance(exc, NotFoundError):
        status_code = status.HTTP_404_NOT_FOUND
    elif isinstance(exc, ConflictError):
        status_code = status.HTTP_409_CONFLICT
    else:
        status_code = int(HTTPStatus.UNPROCESSABLE_ENTITY)
    return _fail_response(status_code, str(exc))


async def _handle_database_error(_request: Request, exc: Exception) -> JSONResponse:
    logger.error("database error: %s", exc)
    return _fail_response(status.HTTP_503_SERVICE_UNAVAILABLE, "Database unavailable")


async def _handle_upstream_error(_request: Request, exc: Exception) -> JSONResponse:
    logger.error("market data provider error: %s", exc)
    return _fail_response(status.HTTP_502_BAD_GATEWAY, "Market data provider unavailable")


async def _handle_request_validation_error(_request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, RequestValidationError):
        raise TypeError(f"Expected RequestValidationError, got {type(exc).__name__}")
    return _fail_response(
        int(HTTPStatus.UNPROCESSABLE_ENTITY),
        _format_validation_errors(exc.errors(), strip_source_prefix=True),
    )


async def _handle_pydantic_validation_error(_request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, PydanticValidationError):
        raise TypeError(f"Expected PydanticValidationError, got {type(exc).__name__}")
    return _fail_response(
        int(HTTPStatus.UNPROCESSABLE_ENTITY),
        _format_validation_errors(exc.errors(), strip_source_prefix=False),
    )


async def _handle_http_exception(_request: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, StarletteHTTPException):
        raise TypeError(f"Expected StarletteHTTPException, got {type(exc).__name__}")
    message = (
        "Route not found"
        if exc.status_code == status.HTTP_404_NOT_FOUND and exc.detail == "Not Found"
        else str(exc.detail)
    )
    return _fail_response(exc.status_code, message, headers=exc.headers)


def _fail_response(
    status_code: int,
    message: str,
    *,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    body = ApiResponse.fail(message).model_dump(mode="json")
    return JSONResponse(status_code=status_code, content=body, headers=headers)


def _format_validation_errors(
    errors: Sequence[object],
    *,
    strip_source_prefix: bool,
) -> str:
    parts: list[str] = []

    for err in errors:
        if not isinstance(err, Mapping):
            parts.append(str(err))
            continue
        loc = err.get("loc", ())
        loc_items = list(loc) if isinstance(loc, Sequence) else []

        if strip_source_prefix and loc_items and loc_items[0] in _FASTAPI_LOC_SOURCES:
            loc_items = loc_items[1:]
        field = ".".join(str(item) for item in loc_items)
        msg = str(err.get("msg", "Invalid input"))
        parts.append(f"{field}: {msg}" if field else msg)
    return "; ".join(parts) if parts else "Validation error"
