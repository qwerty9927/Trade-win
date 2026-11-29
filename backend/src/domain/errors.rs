//! Business-rule failures, independent of HTTP and storage.

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum DomainError {
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    Conflict(String),
    #[error("{0}")]
    Validation(String),
}

impl DomainError {
    pub fn watchlist_not_found(id: &str) -> Self {
        Self::NotFound(format!("Watchlist '{id}' not found"))
    }

    pub fn watchlist_name_taken(name: &str) -> Self {
        Self::Conflict(format!("Watchlist named '{name}' already exists"))
    }

    pub fn market_not_found(id: &str) -> Self {
        Self::NotFound(format!("Market '{id}' not found"))
    }
}
