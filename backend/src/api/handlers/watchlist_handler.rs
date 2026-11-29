//! Thin HTTP layer for watchlists; logic lives in `WatchlistService` and `CreateWatchlist`.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::get,
};

use crate::{
    api::dto::{PageQuery, WatchlistCreate, WatchlistRead, WatchlistUpdate},
    api::extractors::{AppJson, AppQuery},
    api::state::AppState,
    domain::entities::watchlist::{NewWatchlist, WatchlistChanges},
    shared::errors::AppError,
    shared::response::{ApiResponse, PageMeta, Pagination},
};

type JsonResult<T> = Result<Json<ApiResponse<T>>, AppError>;

pub fn router() -> Router<AppState> {
    Router::new().route("/watchlists", get(list_watchlists).post(create_watchlist)).route(
        "/watchlists/{id}",
        get(get_watchlist).patch(update_watchlist).delete(delete_watchlist),
    )
}

async fn list_watchlists(
    State(state): State<AppState>,
    AppQuery(query): AppQuery<PageQuery>,
) -> JsonResult<Vec<WatchlistRead>> {
    let pagination = Pagination::try_from(query)?;
    let (items, total) = state.watchlists.list_page(pagination).await?;
    let meta = PageMeta { total, page: pagination.page, limit: pagination.limit };
    Ok(Json(ApiResponse::ok_with_meta(items.into_iter().map(WatchlistRead::from).collect(), meta)))
}

async fn create_watchlist(
    State(state): State<AppState>,
    AppJson(payload): AppJson<WatchlistCreate>,
) -> Result<(StatusCode, Json<ApiResponse<WatchlistRead>>), AppError> {
    let created = state.create_watchlist.execute(NewWatchlist::try_from(payload)?).await?;
    Ok((StatusCode::CREATED, Json(ApiResponse::ok(created.into()))))
}

async fn get_watchlist(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> JsonResult<WatchlistRead> {
    Ok(Json(ApiResponse::ok(state.watchlists.get(&id).await?.into())))
}

async fn update_watchlist(
    State(state): State<AppState>,
    Path(id): Path<String>,
    AppJson(payload): AppJson<WatchlistUpdate>,
) -> JsonResult<WatchlistRead> {
    let changes = WatchlistChanges::try_from(payload)?;
    Ok(Json(ApiResponse::ok(state.watchlists.update(&id, changes).await?.into())))
}

async fn delete_watchlist(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    state.watchlists.delete(&id).await?;
    Ok(StatusCode::NO_CONTENT)
}
