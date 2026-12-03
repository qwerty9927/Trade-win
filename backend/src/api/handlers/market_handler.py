"""Thin HTTP layer for market data; logic lives in `MarketService`."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from api.dto.market import (
    CandleQuery,
    CandleRead,
    MarketListQuery,
    MarketRead,
    MarketStatsRead,
    parse_product_id,
)
from api.state import get_get_candles, get_market_service
from application.services.market_service import MarketService
from application.use_cases.get_candles import GetCandles
from shared.response import ApiResponse

_MarketListQueryDep = Annotated[MarketListQuery, Query()]
_CandleQueryDep = Annotated[CandleQuery, Query()]
_MarketServiceDep = Annotated[MarketService, Depends(get_market_service)]
_GetCandlesDep = Annotated[GetCandles, Depends(get_get_candles)]

router = APIRouter(prefix="/markets", tags=["markets"])


@router.get("", response_model=ApiResponse[list[MarketRead]])
async def list_markets(
    query: _MarketListQueryDep,
    service: _MarketServiceDep,
) -> ApiResponse[list[MarketRead]]:
    """List tradable markets matching optional `quote` and `q` filters."""
    markets = await service.list_markets(query.to_domain())
    return ApiResponse.ok([MarketRead.from_domain(market) for market in markets])


@router.get("/{product_id}", response_model=ApiResponse[MarketRead])
async def get_market(
    product_id: str,
    service: _MarketServiceDep,
) -> ApiResponse[MarketRead]:
    """Fetch metadata for one tradable market pair."""
    market = await service.get(parse_product_id(product_id))
    return ApiResponse.ok(MarketRead.from_domain(market))


@router.get("/{product_id}/candles", response_model=ApiResponse[list[CandleRead]])
async def get_candles(
    product_id: str,
    query: _CandleQueryDep,
    use_case: _GetCandlesDep,
) -> ApiResponse[list[CandleRead]]:
    """Fetch OHLCV candles for a market pair, from stored history when it covers the page."""
    parsed_id = parse_product_id(product_id)
    request = query.to_request()
    candles = await use_case.execute(parsed_id, request.interval, request.end)
    return ApiResponse.ok([CandleRead.from_domain(candle) for candle in candles])


@router.get("/{product_id}/stats", response_model=ApiResponse[MarketStatsRead])
async def get_stats(
    product_id: str,
    service: _MarketServiceDep,
) -> ApiResponse[MarketStatsRead]:
    """Fetch rolling 24h statistics for a market pair."""
    stats = await service.stats(parse_product_id(product_id))
    return ApiResponse.ok(MarketStatsRead.from_domain(stats))
