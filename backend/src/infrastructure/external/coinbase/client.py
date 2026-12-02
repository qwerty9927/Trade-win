"""Coinbase Exchange public REST client implementing `MarketDataProvider`."""

import asyncio
import json
import time
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import TracebackType
from typing import Self

import httpx

from domain.entities.market import Candle, Market, MarketStats
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from infrastructure.external.coinbase.wire import to_candles, to_markets, to_stats
from shared.errors import UpstreamError
from shared.helpers import ensure_utc, format_utc_seconds

USER_AGENT = "tradewin-backend/0.1.0"
# Coinbase allows 10 public requests per second per IP.
REQUESTS_PER_SECOND = 10
# Coinbase rejects ranged candle requests spanning more than 300 buckets.
MAX_CANDLES_PER_REQUEST = 300
# Longest a request may queue for a rate-limit slot before failing fast.
RATE_LIMIT_WAIT_SECS = 3.0
# Cap upstream JSON responses to protect memory against unexpectedly large payloads.
MAX_RESPONSE_BYTES = 10 * 1024 * 1024


class _AsyncRateLimiter:
    """Async token-bucket limiter capping requests per second with bounded wait."""

    def __init__(self, rate_per_second: int) -> None:
        if rate_per_second <= 0:
            raise ValueError("rate_per_second must be > 0")
        self._rate = float(rate_per_second)
        self._capacity = float(rate_per_second)
        self._tokens = float(rate_per_second)
        self._updated_at = time.monotonic()
        self._lock = asyncio.Lock()

    async def acquire(self, timeout_secs: float) -> None:
        """Reserve one slot or raise TimeoutError if wait would exceed `timeout_secs`."""
        wait_secs = 0.0

        async with self._lock:
            now = time.monotonic()
            elapsed = max(0.0, now - self._updated_at)
            self._tokens = min(self._capacity, self._tokens + elapsed * self._rate)
            self._updated_at = now

            if self._tokens >= 1.0:
                self._tokens -= 1.0
            else:
                deficit = 1.0 - self._tokens
                wait_secs = deficit / self._rate

                if wait_secs > timeout_secs:
                    raise TimeoutError("rate-limit queue full")
                self._tokens -= 1.0

        if wait_secs > 0.0:
            await asyncio.sleep(wait_secs)


class CoinbaseClient:
    """HTTP adapter for Coinbase Exchange public market data endpoints."""

    def __init__(
        self,
        base_url: str,
        timeout_secs: float,
        *,
        rate_limit_wait_secs: float = RATE_LIMIT_WAIT_SECS,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._timeout_secs = timeout_secs
        self._rate_limit_wait_secs = rate_limit_wait_secs
        self._http = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            timeout=timeout_secs,
            follow_redirects=False,
            headers={"User-Agent": USER_AGENT},
            transport=transport,
        )
        self._limiter = _AsyncRateLimiter(REQUESTS_PER_SECOND)

    async def aclose(self) -> None:
        """Close the underlying HTTP connection pool."""
        await self._http.aclose()

    async def list_markets(self) -> list[Market]:
        """Fetch online products and currency names concurrently."""
        try:
            async with asyncio.TaskGroup() as group:
                products_task = group.create_task(self._get_json("/products"))
                currencies_task = group.create_task(self._get_json("/currencies"))
        except* UpstreamError as exc_group:
            raise exc_group.exceptions[0] from exc_group

        products = products_task.result()
        currencies = currencies_task.result()

        if not isinstance(products, list) or not isinstance(currencies, list):
            raise UpstreamError("Coinbase /products or /currencies returned non-array JSON")
        return to_markets(products, currencies)

    async def get_candles(
        self,
        product: ProductId,
        interval: Interval,
        end: datetime | None,
    ) -> list[Candle]:
        """Fetch historical OHLCV candles oldest first."""
        path = f"/products/{product}/candles"

        try:
            params = candle_query(interval, end)
        except OverflowError as exc:
            raise UpstreamError(f"GET {path} failed: {exc}") from exc
        payload = await self._get_json(path, params=params)

        try:
            return to_candles(payload)
        except ValueError as exc:
            raise UpstreamError(f"GET {path} failed: {exc}") from exc

    async def get_stats(self, product: ProductId) -> MarketStats:
        """Fetch rolling 24h market statistics."""
        path = f"/products/{product}/stats"
        payload = await self._get_json(path)

        try:
            return to_stats(payload)
        except (ValueError, ArithmeticError) as exc:
            raise UpstreamError(f"GET {path} failed: {exc}") from exc

    async def _get_json(self, path: str, params: dict[str, str] | None = None) -> object:
        try:
            await self._limiter.acquire(self._rate_limit_wait_secs)
        except TimeoutError as exc:
            raise UpstreamError(f"GET {path} dropped: rate-limit queue full") from exc

        try:
            raw_bytes = await asyncio.wait_for(
                self._fetch_bounded_bytes(path, params),
                timeout=self._timeout_secs,
            )
        except (httpx.HTTPError, TimeoutError, ValueError) as exc:
            raise UpstreamError(f"GET {path} failed: {exc}") from exc

        try:
            return json.loads(
                raw_bytes.decode("utf-8"),
                parse_float=Decimal,
                parse_constant=_reject_non_finite_json,
            )
        except (ValueError, UnicodeDecodeError) as exc:
            raise UpstreamError(f"GET {path} failed: {exc}") from exc

    async def _fetch_bounded_bytes(self, path: str, params: dict[str, str] | None) -> bytes:
        async with self._http.stream("GET", path, params=params) as response:
            if not response.is_success:
                raise UpstreamError(f"GET {path} returned {response.status_code}")
            chunks: list[bytes] = []
            total = 0

            async for chunk in response.aiter_bytes():
                total += len(chunk)

                if total > MAX_RESPONSE_BYTES:
                    raise ValueError(f"response exceeded {MAX_RESPONSE_BYTES} bytes")
                chunks.append(chunk)
            return b"".join(chunks)

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: TracebackType | None,
    ) -> None:
        await self.aclose()


def candle_query(interval: Interval, end: datetime | None) -> dict[str, str]:
    """Build `granularity` plus a `start`/`end` window of at most 300 buckets when `end` is set."""
    params: dict[str, str] = {"granularity": str(interval.seconds)}

    if end is None:
        return params
    end_utc = ensure_utc(end)
    span = timedelta(seconds=interval.seconds * (MAX_CANDLES_PER_REQUEST - 1))

    if end_utc < datetime.min.replace(tzinfo=UTC) + span:
        raise OverflowError("candle window start precedes minimum representable timestamp")
    start_utc = end_utc - span
    params["start"] = format_utc_seconds(start_utc)
    params["end"] = format_utc_seconds(end_utc)
    return params


def _reject_non_finite_json(token: str) -> object:
    raise ValueError(f"non-standard JSON constant {token!r} is not allowed")
