//! Router assembly: every endpoint, the 404 fallback, and middleware layers.

use anyhow::Result;
use axum::Router;
use tower_http::trace::TraceLayer;

use crate::{
    api::{
        handlers::{health_handler, market_handler, watchlist_handler},
        middleware::cors,
        state::AppState,
    },
    config::API_PREFIX,
    domain::errors::DomainError,
    shared::errors::AppError,
};

/// Builds the full router. Pure: no I/O, so tests can call it with fake state.
pub fn create_app(state: AppState, cors_origins: &[String]) -> Result<Router> {
    let api = Router::new()
        .merge(health_handler::router())
        .merge(market_handler::router())
        .merge(watchlist_handler::router());
    Ok(Router::new()
        .nest(API_PREFIX, api)
        .fallback(|| async { AppError::from(DomainError::NotFound("Route not found".to_owned())) })
        .layer(cors::layer(cors_origins)?)
        .layer(TraceLayer::new_for_http())
        .with_state(state))
}
