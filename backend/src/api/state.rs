//! Shared application state: the dependency container handed to every handler.

use std::sync::Arc;

use crate::application::{
    ports::DatabaseHealth,
    services::{MarketService, WatchlistService},
    use_cases::CreateWatchlist,
};

#[derive(Clone)]
pub struct AppState {
    pub markets: MarketService,
    pub watchlists: WatchlistService,
    pub create_watchlist: CreateWatchlist,
    pub database_health: Arc<dyn DatabaseHealth>,
}
