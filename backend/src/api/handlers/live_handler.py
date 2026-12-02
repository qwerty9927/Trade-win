"""Live market WebSocket: streams trades, tickers and link status for one market.

Browsers connect directly, so CORS does not apply; the `Origin` header is checked against the
configured origins instead. Rejections accept the handshake first and then close, so the close
code reaches the browser (a pre-accept close becomes an HTTP 403 that browsers report as 1006).
Close codes: 1008 bad origin or id, 4404 unknown market, 1011 market catalogue unavailable,
1013 viewer limit reached.
"""

import asyncio
import contextlib
from typing import Annotated

from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect

from api.dto.live import LaggedMessage, LiveMessage, StatusMessage, TickerMessage, to_message
from api.dto.market import parse_product_id
from api.state import get_live_hub, get_market_service
from application.ports.market_feed import FeedEvent
from application.services.live_market_hub import LiveMarketHub, Subscription
from application.services.market_service import MarketService
from domain.errors import NotFoundError, ValidationError
from domain.value_objects.product_id import ProductId
from shared.errors import AppError, CapacityError

CLOSE_POLICY_VIOLATION = 1008
CLOSE_INTERNAL_ERROR = 1011
CLOSE_TRY_AGAIN_LATER = 1013
CLOSE_UNKNOWN_MARKET = 4404
UNKNOWN_CLIENT = "unknown"

_HubDep = Annotated[LiveMarketHub, Depends(get_live_hub)]
_MarketServiceDep = Annotated[MarketService, Depends(get_market_service)]

router = APIRouter(tags=["live"])


@router.websocket("/ws/markets/{product_id}")
async def stream_market(
    websocket: WebSocket,
    product_id: str,
    hub: _HubDep,
    markets: _MarketServiceDep,
) -> None:
    """Stream live events for `product_id` until the browser disconnects."""
    allowed: frozenset[str] = websocket.app.state.allowed_origins
    client = websocket.client.host if websocket.client else UNKNOWN_CLIENT

    if websocket.headers.get("origin") not in allowed:
        await _reject(websocket, CLOSE_POLICY_VIOLATION, "origin not allowed")
        return

    try:
        hub.check_capacity(client)
    except CapacityError:
        await _reject(websocket, CLOSE_TRY_AGAIN_LATER, "too many viewers")
        return
    resolved, close_code = await _resolve_market(product_id, markets)

    if resolved is None:
        await _reject(websocket, close_code, "market unavailable")
        return

    try:
        async with hub.subscribe(resolved, client) as subscription:
            await websocket.accept()
            await _send_snapshot(websocket, subscription)
            await _pump(websocket, subscription)
    except CapacityError:
        await _reject(websocket, CLOSE_TRY_AGAIN_LATER, "too many viewers")
    except (WebSocketDisconnect, RuntimeError):
        return  # the browser went away mid-send


async def _reject(websocket: WebSocket, code: int, reason: str) -> None:
    await websocket.accept()
    await websocket.close(code=code, reason=reason)


async def _resolve_market(raw: str, markets: MarketService) -> tuple[ProductId | None, int]:
    try:
        product_id = parse_product_id(raw)
        await markets.get(product_id)
    except ValidationError:
        return (None, CLOSE_POLICY_VIOLATION)
    except NotFoundError:
        return (None, CLOSE_UNKNOWN_MARKET)
    except AppError:
        return (None, CLOSE_INTERNAL_ERROR)
    return (product_id, 0)


async def _send_snapshot(websocket: WebSocket, subscription: Subscription) -> None:
    await _send(websocket, StatusMessage(state=subscription.snapshot.state))

    if subscription.snapshot.ticker is not None:
        await _send(websocket, TickerMessage.from_domain(subscription.snapshot.ticker))


async def _pump(websocket: WebSocket, subscription: Subscription) -> None:
    """Forward events while watching for the browser closing the socket."""
    disconnected = asyncio.create_task(_wait_for_disconnect(websocket))
    next_event: asyncio.Task[FeedEvent] | None = None

    try:
        while True:
            next_event = asyncio.create_task(subscription.get())
            done, _ = await asyncio.wait(
                {next_event, disconnected}, return_when=asyncio.FIRST_COMPLETED
            )

            if next_event not in done:
                return
            event = next_event.result()
            await _send(websocket, to_message(event))

            if subscription.take_lagged():
                await _send(websocket, LaggedMessage())
    finally:
        for task in (next_event, disconnected):
            if task is not None:
                task.cancel()

                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await task


async def _wait_for_disconnect(websocket: WebSocket) -> None:
    """Drain client frames (ignored) until the browser disconnects."""

    while True:
        message = await websocket.receive()

        if message["type"] == "websocket.disconnect":
            return


async def _send(websocket: WebSocket, message: LiveMessage) -> None:
    await websocket.send_text(message.model_dump_json())
