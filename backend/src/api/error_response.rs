//! Maps `AppError` to an HTTP status + `ApiResponse` envelope.

use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};

use crate::{
    domain::errors::DomainError,
    shared::{errors::AppError, response::ApiResponse},
};

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        match &self {
            Self::Database(err) => tracing::error!(error = %err, "database error"),
            Self::Upstream(err) => tracing::error!(error = %err, "market data provider error"),
            Self::Domain(_) => {}
        }
        (status(&self), Json(ApiResponse::<()>::fail(public_message(&self)))).into_response()
    }
}

fn status(error: &AppError) -> StatusCode {
    match error {
        AppError::Domain(DomainError::NotFound(_)) => StatusCode::NOT_FOUND,
        AppError::Domain(DomainError::Conflict(_)) => StatusCode::CONFLICT,
        AppError::Domain(DomainError::Validation(_)) => StatusCode::UNPROCESSABLE_ENTITY,
        AppError::Database(_) => StatusCode::SERVICE_UNAVAILABLE,
        AppError::Upstream(_) => StatusCode::BAD_GATEWAY,
    }
}

/// Message safe to show to clients (database and provider internals are never exposed).
fn public_message(error: &AppError) -> String {
    match error {
        AppError::Domain(err) => err.to_string(),
        AppError::Database(_) => "Database unavailable".to_owned(),
        AppError::Upstream(_) => "Market data provider unavailable".to_owned(),
    }
}
