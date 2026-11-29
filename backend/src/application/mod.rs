//! Application layer: use cases and services orchestrating the domain through ports.

pub mod ports {
    pub mod database_health;
    pub mod market_data_provider;
    pub mod watchlist_repository;

    pub use database_health::DatabaseHealth;
    pub use market_data_provider::MarketDataProvider;
    pub use watchlist_repository::WatchlistRepository;
}

pub mod use_cases {
    pub mod create_watchlist;

    pub use create_watchlist::CreateWatchlist;
}

pub mod services {
    pub mod market_service;
    pub mod watchlist_service;

    pub use market_service::MarketService;
    pub use watchlist_service::WatchlistService;
}
