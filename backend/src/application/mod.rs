//! Application layer: use cases and services orchestrating the domain through ports.

pub mod ports {
    pub mod database_health;
    pub mod watchlist_repository;

    pub use database_health::DatabaseHealth;
    pub use watchlist_repository::WatchlistRepository;
}

pub mod use_cases {
    pub mod create_watchlist;

    pub use create_watchlist::CreateWatchlist;
}

pub mod services {
    pub mod watchlist_service;

    pub use watchlist_service::WatchlistService;
}
