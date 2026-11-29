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

fn status(error: &AppError) -> StatusCode {
    match error {
        AppError::Domain(DomainError::NotFound(_)) => StatusCode::NOT_FOUND,
        AppError::Domain(DomainError::Conflict(_)) => StatusCode::CONFLICT,
        AppError::Domain(DomainError::Validation(_)) => StatusCode::UNPROCESSABLE_ENTITY,
        AppError::Database(_) => StatusCode::SERVICE_UNAVAILABLE,
    }
}

/// Message safe to show to clients (database internals are never exposed).
fn public_message(error: &AppError) -> String {
    match error {
        AppError::Domain(err) => err.to_string(),
        AppError::Database(_) => "Database unavailable".to_owned(),
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        if let Self::Database(err) = &self {
            tracing::error!(error = %err, "database error");
        }
        (status(&self), Json(ApiResponse::<()>::fail(public_message(&self)))).into_response()
    }
}
