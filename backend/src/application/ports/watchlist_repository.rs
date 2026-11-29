//! Persistence port for watchlists. Services depend on this trait, not on MongoDB.

use async_trait::async_trait;

use crate::{
    domain::entities::watchlist::{NewWatchlist, Watchlist, WatchlistChanges},
    shared::errors::AppError,
};

#[async_trait]
pub trait WatchlistRepository: Send + Sync {
    /// Newest first. Returns the page plus the total count.
    async fn list_page(&self, skip: u64, limit: u64) -> Result<(Vec<Watchlist>, u64), AppError>;
    async fn get(&self, id: &str) -> Result<Option<Watchlist>, AppError>;
    /// Fails with `DomainError::Conflict` when the name is taken.
    async fn create(&self, new: NewWatchlist) -> Result<Watchlist, AppError>;
    /// `Ok(None)` when no watchlist has this id.
    async fn update(
        &self,
        id: &str,
        changes: WatchlistChanges,
    ) -> Result<Option<Watchlist>, AppError>;
    async fn delete(&self, id: &str) -> Result<bool, AppError>;
}
