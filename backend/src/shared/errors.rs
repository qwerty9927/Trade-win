//! Application-wide error type. Framework-free: the HTTP mapping lives in
//! `api::error_response`, and driver conversions live in `infrastructure`.

use crate::domain::errors::DomainError;

pub type BoxError = Box<dyn std::error::Error + Send + Sync>;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error(transparent)]
    Domain(#[from] DomainError),
    /// Storage failure. Infrastructure adapters convert their driver errors into this.
    #[error("database error: {0}")]
    Database(#[source] BoxError),
}
