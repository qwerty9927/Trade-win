use axum::{Json, Router, extract::State, http::StatusCode, routing::get};
use serde::Serialize;

use crate::{api::state::AppState, shared::response::ApiResponse};

#[derive(Debug, Serialize)]
pub struct HealthStatus {
    status: &'static str,
    database: &'static str,
}

pub fn router() -> Router<AppState> {
    Router::new().route("/health", get(health))
}

async fn health(State(state): State<AppState>) -> (StatusCode, Json<ApiResponse<HealthStatus>>) {
    if state.database_health.ping().await {
        let body = ApiResponse::ok(HealthStatus { status: "ok", database: "up" });
        return (StatusCode::OK, Json(body));
    }
    let body = ApiResponse {
        success: false,
        data: Some(HealthStatus { status: "degraded", database: "down" }),
        error: Some("Database unreachable".to_owned()),
        meta: None,
    };
    (StatusCode::SERVICE_UNAVAILABLE, Json(body))
}
