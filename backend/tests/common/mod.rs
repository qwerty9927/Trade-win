//! Shared test helpers: in-memory repository, fake health check, request helper.
#![allow(dead_code)] // each test crate uses a different subset

use std::{
    str::FromStr,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

use async_trait::async_trait;
use axum::{
    Router,
    body::Body,
    http::{Method, Request, StatusCode, header},
};
use chrono::{DateTime, Utc};
use http_body_util::BodyExt;
use rust_decimal::Decimal;
use serde_json::Value;
use tower::ServiceExt;
use tradewin_backend::{
    api::state::AppState,
    application::{
        ports::{DatabaseHealth, MarketDataProvider, WatchlistRepository},
        services::{MarketService, WatchlistService},
        use_cases::CreateWatchlist,
    },
    create_app,
    domain::{
        entities::{
            market::{Candle, Market, MarketStats},
            watchlist::{NewWatchlist, Watchlist, WatchlistChanges},
        },
        errors::DomainError,
        value_objects::{Interval, ProductId},
    },
    shared::errors::AppError,
};

pub const API: &str = "/api/v1";

#[derive(Default)]
pub struct InMemoryWatchlistRepository {
    /// Insertion order; newest last.
    items: Mutex<Vec<Watchlist>>,
    next_id: AtomicU64,
}

impl InMemoryWatchlistRepository {
    fn snapshot(&self) -> Vec<Watchlist> {
        self.items.lock().expect("lock poisoned").clone()
    }

    fn replace(&self, items: Vec<Watchlist>) {
        *self.items.lock().expect("lock poisoned") = items;
    }
}

#[async_trait]
impl WatchlistRepository for InMemoryWatchlistRepository {
    async fn list_page(&self, skip: u64, limit: u64) -> Result<(Vec<Watchlist>, u64), AppError> {
        let items = self.snapshot();
        let total = items.len() as u64;
        let page = items.into_iter().rev().skip(skip as usize).take(limit as usize).collect();
        Ok((page, total))
    }

    async fn get(&self, id: &str) -> Result<Option<Watchlist>, AppError> {
        Ok(self.snapshot().into_iter().find(|w| w.id == id))
    }

    async fn create(&self, new: NewWatchlist) -> Result<Watchlist, AppError> {
        let items = self.snapshot();
        if items.iter().any(|w| w.name == new.name) {
            return Err(DomainError::watchlist_name_taken(&new.name).into());
        }
        let now = Utc::now();
        let id = format!("{:024x}", self.next_id.fetch_add(1, Ordering::SeqCst) + 1);
        let created = Watchlist {
            id,
            name: new.name,
            symbols: new.symbols,
            created_at: now,
            updated_at: now,
        };
        self.replace(items.into_iter().chain([created.clone()]).collect());
        Ok(created)
    }

    async fn update(
        &self,
        id: &str,
        changes: WatchlistChanges,
    ) -> Result<Option<Watchlist>, AppError> {
        let items = self.snapshot();
        let Some(current) = items.iter().find(|w| w.id == id).cloned() else { return Ok(None) };
        if let Some(name) = &changes.name {
            if items.iter().any(|w| &w.name == name && w.id != id) {
                return Err(DomainError::watchlist_name_taken(name).into());
            }
        }
        let updated = Watchlist {
            name: changes.name.unwrap_or(current.name),
            symbols: changes.symbols.unwrap_or(current.symbols),
            updated_at: Utc::now(),
            ..current
        };
        self.replace(
            items.into_iter().map(|w| if w.id == id { updated.clone() } else { w }).collect(),
        );
        Ok(Some(updated))
    }

    async fn delete(&self, id: &str) -> Result<bool, AppError> {
        let items = self.snapshot();
        let before = items.len();
        let remaining: Vec<_> = items.into_iter().filter(|w| w.id != id).collect();
        let removed = remaining.len() != before;
        self.replace(remaining);
        Ok(removed)
    }
}

pub struct FakeHealth(pub bool);

#[async_trait]
impl DatabaseHealth for FakeHealth {
    async fn ping(&self) -> bool {
        self.0
    }
}

/// Serves BTC-USD, ETH-USD, ETH-EUR and SOL-USD; counts `list_markets` calls. With `failing`,
/// every call returns `AppError::Upstream`.
#[derive(Default)]
pub struct FakeMarketDataProvider {
    pub failing: bool,
    pub list_calls: AtomicU64,
    pub stats_calls: AtomicU64,
}

impl FakeMarketDataProvider {
    pub fn failing() -> Self {
        Self { failing: true, ..Self::default() }
    }

    fn check(&self) -> Result<(), AppError> {
        if self.failing { Err(AppError::Upstream("provider down".into())) } else { Ok(()) }
    }
}

pub fn dec(value: &str) -> Decimal {
    Decimal::from_str(value).expect("decimal")
}

fn market(id: &str, base_name: &str, quote_name: &str) -> Market {
    Market {
        id: ProductId::parse(id).expect("id"),
        base_name: base_name.to_owned(),
        quote_name: quote_name.to_owned(),
        price_increment: dec("0.01"),
    }
}

#[async_trait]
impl MarketDataProvider for FakeMarketDataProvider {
    async fn list_markets(&self) -> Result<Vec<Market>, AppError> {
        self.list_calls.fetch_add(1, Ordering::SeqCst);
        self.check()?;
        Ok(vec![
            market("SOL-USD", "Solana", "US Dollar"),
            market("ETH-EUR", "Ether", "Euro"),
            market("BTC-USD", "Bitcoin", "US Dollar"),
            market("ETH-USD", "Ether", "US Dollar"),
        ])
    }

    async fn get_candles(
        &self,
        _product: &ProductId,
        interval: Interval,
        _end: Option<DateTime<Utc>>,
    ) -> Result<Vec<Candle>, AppError> {
        self.check()?;
        let candle = |index: i64, close: &str| Candle {
            time: DateTime::from_timestamp(1_795_824_000 + index * interval.seconds(), 0)
                .expect("timestamp"),
            open: dec("100"),
            high: dec("110"),
            low: dec("90"),
            close: dec(close),
            volume: dec("1.5"),
        };
        Ok(vec![candle(0, "105"), candle(1, "95.5")])
    }

    async fn get_stats(&self, _product: &ProductId) -> Result<MarketStats, AppError> {
        self.stats_calls.fetch_add(1, Ordering::SeqCst);
        self.check()?;
        Ok(MarketStats {
            open: dec("200"),
            high: dec("210"),
            low: dec("190"),
            last: dec("190"),
            volume: dec("12.5"),
        })
    }
}

pub fn test_app(database_up: bool) -> Router {
    test_app_with_markets(database_up, Arc::new(FakeMarketDataProvider::default()))
}

pub fn test_app_with_markets(database_up: bool, provider: Arc<dyn MarketDataProvider>) -> Router {
    let repository: Arc<dyn WatchlistRepository> = Arc::new(InMemoryWatchlistRepository::default());
    let state = AppState {
        markets: MarketService::new(provider, Duration::from_secs(60)),
        watchlists: WatchlistService::new(Arc::clone(&repository)),
        create_watchlist: CreateWatchlist::new(repository),
        database_health: Arc::new(FakeHealth(database_up)),
    };
    create_app(state, &["http://localhost:3000".to_owned()]).expect("valid test app")
}

/// Sends a request and returns the status plus the parsed JSON body (`Null` when empty).
pub async fn send(
    app: &Router,
    method: Method,
    uri: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let builder = Request::builder().method(method).uri(uri);
    let request = match body {
        Some(json) => builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(json.to_string())),
        None => builder.body(Body::empty()),
    }
    .expect("valid request");

    let response = app.clone().oneshot(request).await.expect("infallible router");
    let status = response.status();
    let bytes = response.into_body().collect().await.expect("readable body").to_bytes();
    let json = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).expect("JSON body")
    };
    (status, json)
}
