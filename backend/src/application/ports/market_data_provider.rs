//! Port for an external market data source (e.g. Coinbase Exchange). Services depend on this
//! trait, not on any HTTP client.

use async_trait::async_trait;
use chrono::{DateTime, Utc};

use crate::{
    domain::{
        entities::market::{Candle, Market, MarketStats},
        value_objects::{Interval, ProductId},
    },
    shared::errors::AppError,
};

#[async_trait]
pub trait MarketDataProvider: Send + Sync {
    /// Every market that is currently tradable. Fails with `AppError::Upstream`.
    async fn list_markets(&self) -> Result<Vec<Market>, AppError>;

    /// Candles oldest first, ending at `end` (now when `None`). At most a few hundred per call;
    /// buckets without trades are absent.
    async fn get_candles(
        &self,
        product: &ProductId,
        interval: Interval,
        end: Option<DateTime<Utc>>,
    ) -> Result<Vec<Candle>, AppError>;

    /// Rolling 24h statistics.
    async fn get_stats(&self, product: &ProductId) -> Result<MarketStats, AppError>;
}
