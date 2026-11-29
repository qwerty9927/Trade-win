//! Use case: create a watchlist from validated input.

use std::sync::Arc;

use crate::{
    application::ports::WatchlistRepository,
    domain::entities::watchlist::{NewWatchlist, Watchlist},
    shared::errors::AppError,
};

#[derive(Clone)]
pub struct CreateWatchlist {
    repository: Arc<dyn WatchlistRepository>,
}

impl CreateWatchlist {
    pub fn new(repository: Arc<dyn WatchlistRepository>) -> Self {
        Self { repository }
    }

    /// Fails with `DomainError::Conflict` when the name is already taken.
    pub async fn execute(&self, new: NewWatchlist) -> Result<Watchlist, AppError> {
        self.repository.create(new).await
    }
}
