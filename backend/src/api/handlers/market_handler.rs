//! Thin HTTP layer for market data; logic lives in `MarketService`.

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::get,
};

use crate::{
    api::{
        dto::market::{
            CandleQuery, CandleRead, CandleRequest, MarketListQuery, MarketRead, MarketStatsRead,
            parse_product_id,
        },
        extractors::AppQuery,
        state::AppState,
    },
    domain::entities::market::MarketQuery,
    shared::{errors::AppError, response::ApiResponse},
};

type JsonResult<T> = Result<Json<ApiResponse<T>>, AppError>;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/markets", get(list_markets))
        .route("/markets/{product_id}", get(get_market))
        .route("/markets/{product_id}/candles", get(get_candles))
        .route("/markets/{product_id}/stats", get(get_stats))
}

async fn list_markets(
    State(state): State<AppState>,
    AppQuery(query): AppQuery<MarketListQuery>,
) -> JsonResult<Vec<MarketRead>> {
    let markets = state.markets.list(&MarketQuery::try_from(query)?).await?;
    Ok(Json(ApiResponse::ok(markets.into_iter().map(MarketRead::from).collect())))
}

async fn get_market(
    State(state): State<AppState>,
    Path(product_id): Path<String>,
) -> JsonResult<MarketRead> {
    let market = state.markets.get(&parse_product_id(&product_id)?).await?;
    Ok(Json(ApiResponse::ok(market.into())))
}

async fn get_candles(
    State(state): State<AppState>,
    Path(product_id): Path<String>,
    AppQuery(query): AppQuery<CandleQuery>,
) -> JsonResult<Vec<CandleRead>> {
    let id = parse_product_id(&product_id)?;
    let request = CandleRequest::try_from(query)?;
    let candles = state.markets.candles(&id, request.interval, request.end).await?;
    Ok(Json(ApiResponse::ok(candles.into_iter().map(CandleRead::from).collect())))
}

async fn get_stats(
    State(state): State<AppState>,
    Path(product_id): Path<String>,
) -> JsonResult<MarketStatsRead> {
    let stats = state.markets.stats(&parse_product_id(&product_id)?).await?;
    Ok(Json(ApiResponse::ok(stats.into())))
}
