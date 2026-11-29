//! Market catalogue and data. Caches the market list (with failure backoff) and recent 24h
//! stats, and validates product ids before asking the provider for candles or stats.

use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use chrono::{DateTime, Utc};
use tokio::sync::Mutex;

use crate::{
    application::ports::MarketDataProvider,
    domain::{
        entities::market::{Candle, Market, MarketQuery, MarketStats},
        errors::DomainError,
        value_objects::{Interval, ProductId},
    },
    shared::errors::AppError,
};

/// After a failed refresh with no list to fall back on, fail fast for this long.
const COLD_RETRY_AFTER: Duration = Duration::from_secs(5);
/// After a failed refresh while a stale list exists, keep serving it for this long.
const STALE_RETRY_AFTER: Duration = Duration::from_secs(30);
/// 24h stats barely move within seconds; caching them caps provider calls from many viewers.
const STATS_TTL: Duration = Duration::from_secs(10);

enum ListState {
    Empty,
    Loaded { markets: Arc<[Market]>, refresh_at: Instant },
    Failed { retry_at: Instant },
}

type StatsCache = HashMap<ProductId, (Instant, MarketStats)>;

#[derive(Clone)]
pub struct MarketService {
    provider: Arc<dyn MarketDataProvider>,
    ttl: Duration,
    /// A mutex (not a RwLock) so concurrent cache misses trigger a single provider call.
    list: Arc<Mutex<ListState>>,
    stats: Arc<Mutex<StatsCache>>,
}

fn recently_failed() -> AppError {
    AppError::Upstream("market list unavailable; retrying shortly".into())
}

impl MarketService {
    pub fn new(provider: Arc<dyn MarketDataProvider>, ttl: Duration) -> Self {
        Self {
            provider,
            ttl,
            list: Arc::new(Mutex::new(ListState::Empty)),
            stats: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// Matching markets, exact base-currency matches first, then by id.
    pub async fn list(&self, query: &MarketQuery) -> Result<Vec<Market>, AppError> {
        let markets = self.markets().await?;
        let mut matching: Vec<Market> =
            markets.iter().filter(|m| query.matches(m)).cloned().collect();
        matching.sort_by(|a, b| query.rank(a).cmp(&query.rank(b)));
        Ok(matching)
    }

    pub async fn get(&self, id: &ProductId) -> Result<Market, AppError> {
        self.markets()
            .await?
            .iter()
            .find(|market| &market.id == id)
            .cloned()
            .ok_or_else(|| DomainError::market_not_found(id.as_str()).into())
    }

    pub async fn candles(
        &self,
        id: &ProductId,
        interval: Interval,
        end: Option<DateTime<Utc>>,
    ) -> Result<Vec<Candle>, AppError> {
        self.get(id).await?;
        self.provider.get_candles(id, interval, end).await
    }

    /// 24h stats, cached per market for `STATS_TTL`.
    pub async fn stats(&self, id: &ProductId) -> Result<MarketStats, AppError> {
        self.get(id).await?;
        let now = Instant::now();
        if let Some((_, cached)) = self.stats.lock().await.get(id).filter(|(at, _)| *at > now) {
            return Ok(cached.clone());
        }
        let fresh = self.provider.get_stats(id).await?;
        let mut cache = self.stats.lock().await;
        cache.retain(|_, (expires_at, _)| *expires_at > now);
        cache.insert(id.clone(), (Instant::now() + STATS_TTL, fresh.clone()));
        Ok(fresh)
    }

    /// Cached list, refreshed after `ttl`. A failed refresh serves the stale list (retrying in
    /// `STALE_RETRY_AFTER`) or, with nothing cached, fails fast for `COLD_RETRY_AFTER`.
    async fn markets(&self) -> Result<Arc<[Market]>, AppError> {
        let mut state = self.list.lock().await;
        let now = Instant::now();
        match &*state {
            ListState::Loaded { markets, refresh_at } if now < *refresh_at => {
                return Ok(Arc::clone(markets));
            }
            ListState::Failed { retry_at } if now < *retry_at => return Err(recently_failed()),
            _ => {}
        }
        match self.provider.list_markets().await {
            Ok(fresh) => {
                let markets: Arc<[Market]> = fresh.into();
                let refresh_at = Instant::now() + self.ttl;
                *state = ListState::Loaded { markets: Arc::clone(&markets), refresh_at };
                Ok(markets)
            }
            Err(err) => {
                let (next, result) = fallback(&state, err);
                *state = next;
                result
            }
        }
    }
}

/// Next cache state and result after a failed refresh.
fn fallback(state: &ListState, err: AppError) -> (ListState, Result<Arc<[Market]>, AppError>) {
    match state {
        ListState::Loaded { markets, .. } => {
            tracing::warn!(error = %err, "market list refresh failed; serving stale list");
            let refresh_at = Instant::now() + STALE_RETRY_AFTER;
            (
                ListState::Loaded { markets: Arc::clone(markets), refresh_at },
                Ok(Arc::clone(markets)),
            )
        }
        ListState::Empty | ListState::Failed { .. } => {
            (ListState::Failed { retry_at: Instant::now() + COLD_RETRY_AFTER }, Err(err))
        }
    }
}
