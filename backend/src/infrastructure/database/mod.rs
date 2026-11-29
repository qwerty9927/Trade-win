//! Database adapter: MongoDB client, indexes, health check.

pub mod mongo;

pub use mongo::{MongoHealth, WATCHLIST_COLLECTION, connect, ensure_indexes};
