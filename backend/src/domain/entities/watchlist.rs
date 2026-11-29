//! Watchlist domain types. Inputs (`NewWatchlist`, `WatchlistChanges`) are already validated.

use chrono::{DateTime, Utc};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Watchlist {
    pub id: String,
    pub name: String,
    pub symbols: Vec<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewWatchlist {
    pub name: String,
    pub symbols: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct WatchlistChanges {
    pub name: Option<String>,
    pub symbols: Option<Vec<String>>,
}

impl WatchlistChanges {
    pub fn is_empty(&self) -> bool {
        self.name.is_none() && self.symbols.is_none()
    }
}
