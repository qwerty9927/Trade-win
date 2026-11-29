//! Infrastructure layer: adapters implementing application ports (MongoDB).

pub mod database;

pub mod repositories {
    pub mod watchlist_repository_impl;

    pub use watchlist_repository_impl::MongoWatchlistRepository;
}
