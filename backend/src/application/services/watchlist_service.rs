//! Watchlist business logic. Depends only on the repository trait.

use std::sync::Arc;

use crate::{
    application::ports::WatchlistRepository,
    domain::{
        entities::watchlist::{Watchlist, WatchlistChanges},
        errors::DomainError,
    },
    shared::{errors::AppError, response::Pagination},
};

#[derive(Clone)]
pub struct WatchlistService {
    repository: Arc<dyn WatchlistRepository>,
}

fn not_found(id: &str) -> AppError {
    DomainError::watchlist_not_found(id).into()
}

impl WatchlistService {
    pub fn new(repository: Arc<dyn WatchlistRepository>) -> Self {
        Self { repository }
    }

    pub async fn list_page(
        &self,
        pagination: Pagination,
    ) -> Result<(Vec<Watchlist>, u64), AppError> {
        self.repository.list_page(pagination.skip(), pagination.limit).await
    }

    pub async fn get(&self, id: &str) -> Result<Watchlist, AppError> {
        self.repository.get(id).await?.ok_or_else(|| not_found(id))
    }

    pub async fn update(&self, id: &str, changes: WatchlistChanges) -> Result<Watchlist, AppError> {
        if changes.is_empty() {
            return self.get(id).await;
        }
        self.repository.update(id, changes).await?.ok_or_else(|| not_found(id))
    }

    pub async fn delete(&self, id: &str) -> Result<(), AppError> {
        if self.repository.delete(id).await? { Ok(()) } else { Err(not_found(id)) }
    }
}
