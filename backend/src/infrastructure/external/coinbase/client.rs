//! Coinbase Exchange public REST client implementing `MarketDataProvider`.

use std::{num::NonZeroU32, time::Duration};

use anyhow::Context;
use async_trait::async_trait;
use chrono::{DateTime, SecondsFormat, TimeDelta, Utc};
use governor::{DefaultDirectRateLimiter, Quota, RateLimiter};
use reqwest::redirect::Policy;
use serde::de::DeserializeOwned;
use serde_json::Value;

use super::wire::{self, CandleWire, StatsWire};
use crate::{
    application::ports::MarketDataProvider,
    domain::{
        entities::market::{Candle, Market, MarketStats},
        value_objects::{Interval, ProductId},
    },
    shared::errors::AppError,
};

const USER_AGENT: &str = concat!("tradewin-backend/", env!("CARGO_PKG_VERSION"));
/// Coinbase allows 10 public requests per second per IP.
const REQUESTS_PER_SECOND: u32 = 10;
/// Coinbase rejects ranged candle requests spanning more than 300 buckets.
const MAX_CANDLES_PER_REQUEST: i64 = 300;
/// Longest a request may queue for a rate-limit slot before failing fast instead of piling up.
const RATE_LIMIT_WAIT: Duration = Duration::from_secs(3);

#[derive(Debug, thiserror::Error)]
enum CoinbaseError {
    #[error("GET {path} dropped: rate-limit queue full")]
    RateLimited { path: String },
    #[error("GET {path} returned {status}")]
    Status { path: String, status: reqwest::StatusCode },
    #[error("GET {path} failed: {source}")]
    Request {
        path: String,
        #[source]
        source: reqwest::Error,
    },
}

fn upstream(err: CoinbaseError) -> AppError {
    AppError::Upstream(Box::new(err))
}

pub struct CoinbaseClient {
    http: reqwest::Client,
    base_url: String,
    limiter: DefaultDirectRateLimiter,
}

impl CoinbaseClient {
    pub fn new(base_url: &str, timeout: Duration) -> anyhow::Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(timeout)
            .redirect(Policy::none())
            .user_agent(USER_AGENT)
            .build()
            .context("failed to build HTTP client")?;
        let rate = NonZeroU32::new(REQUESTS_PER_SECOND).context("rate limit must be > 0")?;
        Ok(Self {
            http,
            base_url: base_url.trim_end_matches('/').to_owned(),
            limiter: RateLimiter::direct(Quota::per_second(rate)),
        })
    }

    async fn get_json<T: DeserializeOwned>(
        &self,
        path: &str,
        query: &[(&str, String)],
    ) -> Result<T, AppError> {
        if tokio::time::timeout(RATE_LIMIT_WAIT, self.limiter.until_ready()).await.is_err() {
            return Err(upstream(CoinbaseError::RateLimited { path: path.to_owned() }));
        }
        let failed = |source| upstream(CoinbaseError::Request { path: path.to_owned(), source });
        let response = self
            .http
            .get(format!("{}{path}", self.base_url))
            .query(query)
            .send()
            .await
            .map_err(failed)?;
        let status = response.status();
        if !status.is_success() {
            return Err(upstream(CoinbaseError::Status { path: path.to_owned(), status }));
        }
        response.json::<T>().await.map_err(failed)
    }
}

/// `granularity`, plus a `start`/`end` window of at most 300 buckets when `end` is given.
fn candle_query(interval: Interval, end: Option<DateTime<Utc>>) -> Vec<(&'static str, String)> {
    let granularity = ("granularity", interval.seconds().to_string());
    let Some(end) = end else { return vec![granularity] };
    let span = TimeDelta::seconds(interval.seconds() * (MAX_CANDLES_PER_REQUEST - 1));
    let format = |at: DateTime<Utc>| at.to_rfc3339_opts(SecondsFormat::Secs, true);
    vec![granularity, ("start", format(end - span)), ("end", format(end))]
}

#[async_trait]
impl MarketDataProvider for CoinbaseClient {
    async fn list_markets(&self) -> Result<Vec<Market>, AppError> {
        let (products, currencies) = tokio::try_join!(
            self.get_json::<Vec<Value>>("/products", &[]),
            self.get_json::<Vec<Value>>("/currencies", &[]),
        )?;
        Ok(wire::to_markets(products, currencies))
    }

    async fn get_candles(
        &self,
        product: &ProductId,
        interval: Interval,
        end: Option<DateTime<Utc>>,
    ) -> Result<Vec<Candle>, AppError> {
        let path = format!("/products/{product}/candles");
        let rows: Vec<CandleWire> = self.get_json(&path, &candle_query(interval, end)).await?;
        Ok(wire::to_candles(rows))
    }

    async fn get_stats(&self, product: &ProductId) -> Result<MarketStats, AppError> {
        let path = format!("/products/{product}/stats");
        Ok(self.get_json::<StatsWire>(&path, &[]).await?.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn candle_query_without_end_sends_only_granularity() {
        assert_eq!(candle_query(Interval::H1, None), vec![("granularity", "3600".to_owned())]);
    }

    #[test]
    fn candle_query_with_end_spans_at_most_300_buckets() {
        let end = DateTime::from_timestamp(1_795_910_400, 0).expect("valid timestamp");

        let query = candle_query(Interval::M1, Some(end));

        assert_eq!(query[0], ("granularity", "60".to_owned()));
        assert_eq!(query[1], ("start", "2026-11-28T19:01:00Z".to_owned()));
        assert_eq!(query[2], ("end", "2026-11-29T00:00:00Z".to_owned()));
    }
}
