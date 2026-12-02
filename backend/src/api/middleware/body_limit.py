"""ASGI middleware enforcing a maximum HTTP request body size."""

from http import HTTPStatus

from fastapi import HTTPException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from shared.response import ApiResponse

DEFAULT_MAX_BODY_BYTES = 262_144  # 256 KiB
_INVALID_CONTENT_LENGTH = object()


class _LimitedBodyReader:
    """ASGI receive wrapper enforcing a cumulative byte limit."""

    def __init__(self, receive: Receive, max_bytes: int) -> None:
        self._receive = receive
        self._max_bytes = max_bytes
        self._received = 0

    async def __call__(self) -> Message:
        message = await self._receive()

        if message["type"] == "http.request":
            body = message.get("body", b"")
            self._received += len(body)

            if self._received > self._max_bytes:
                raise HTTPException(
                    status_code=int(HTTPStatus.REQUEST_ENTITY_TOO_LARGE),
                    detail="Request body too large",
                )
        return message


class MaxBodySizeMiddleware:
    """Reject HTTP requests whose Content-Length or streamed body exceeds `max_bytes`."""

    def __init__(self, app: ASGIApp, max_bytes: int = DEFAULT_MAX_BODY_BYTES) -> None:
        self._app = app
        self._max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        content_length = _parse_content_length(scope)

        if content_length is _INVALID_CONTENT_LENGTH:
            await _send_error(
                scope,
                receive,
                send,
                HTTPStatus.BAD_REQUEST,
                "Invalid Content-Length",
            )
            return

        if isinstance(content_length, int) and content_length > self._max_bytes:
            await _send_error(
                scope,
                receive,
                send,
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                "Request body too large",
            )
            return

        limited_receive = _LimitedBodyReader(receive, self._max_bytes)
        await self._app(scope, limited_receive, send)


def _parse_content_length(scope: Scope) -> int | object | None:
    values = [
        raw_value for key, raw_value in scope.get("headers", ()) if key.lower() == b"content-length"
    ]

    if not values:
        return None

    if len(values) > 1:
        return _INVALID_CONTENT_LENGTH

    try:
        decoded = values[0].decode("ascii")
    except UnicodeDecodeError:
        return _INVALID_CONTENT_LENGTH

    if not decoded or not decoded.isascii() or not decoded.isdigit():
        return _INVALID_CONTENT_LENGTH

    try:
        return int(decoded)
    except ValueError:
        return _INVALID_CONTENT_LENGTH


async def _send_error(
    scope: Scope,
    receive: Receive,
    send: Send,
    status_code: HTTPStatus,
    message: str,
) -> None:
    body = ApiResponse.fail(message).model_dump(mode="json")
    response = JSONResponse(status_code=int(status_code), content=body)
    await response(scope, receive, send)
