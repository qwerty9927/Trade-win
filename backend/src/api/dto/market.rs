//! Market request/response schemas and their validation into domain inputs.

use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

use super::validation_error;
use crate::domain::{
    entities::market::{Candle, Market, MarketQuery, MarketStats},
    errors::DomainError,
    value_objects::{Interval, ProductId, is_code},
};

pub const MAX_SEARCH_LEN: usize = 32;

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MarketListQuery {
    pub quote: Option<String>,
    pub q: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CandleQuery {
    pub interval: Option<String>,
    pub end: Option<String>,
}

/// A validated candle request: interval defaults to `Interval::DEFAULT`, `end` to now.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CandleRequest {
    pub interval: Interval,
    pub end: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
pub struct MarketRead {
    pub id: String,
    pub base: String,
    pub quote: String,
    pub base_name: String,
    pub quote_name: String,
    pub description: String,
    pub price_increment: Decimal,
}

/// Decimals serialize as strings so no precision is lost in JSON.
#[derive(Debug, Serialize)]
pub struct CandleRead {
    /// Bucket start, Unix seconds.
    pub time: i64,
    pub open: Decimal,
    pub high: Decimal,
    pub low: Decimal,
    pub close: Decimal,
    pub volume: Decimal,
}

#[derive(Debug, Serialize)]
pub struct MarketStatsRead {
    pub open: Decimal,
    pub high: Decimal,
    pub low: Decimal,
    pub last: Decimal,
    pub volume: Decimal,
    pub change: Decimal,
    pub change_percent: Decimal,
}

impl TryFrom<MarketListQuery> for MarketQuery {
    type Error = DomainError;

    fn try_from(input: MarketListQuery) -> Result<Self, Self::Error> {
        let quote = non_empty(input.quote).map(|q| q.to_ascii_uppercase());
        let text = non_empty(input.q).map(|q| q.to_lowercase());
        let quote_err = quote
            .as_deref()
            .filter(|q| !is_code(q))
            .map(|_| "quote: must be a currency code, e.g. USD".to_owned());
        let text_err = text
            .as_deref()
            .filter(|t| t.chars().count() > MAX_SEARCH_LEN)
            .map(|_| format!("q: at most {MAX_SEARCH_LEN} characters"));
        match (quote_err, text_err) {
            (None, None) => Ok(Self { quote, text }),
            (quote_err, text_err) => Err(validation_error([quote_err, text_err])),
        }
    }
}

impl TryFrom<CandleQuery> for CandleRequest {
    type Error = DomainError;

    fn try_from(input: CandleQuery) -> Result<Self, Self::Error> {
        let interval =
            non_empty(input.interval).map_or(Ok(Interval::DEFAULT), |raw| Interval::parse(&raw));
        let end = non_empty(input.end)
            .map(|raw| {
                DateTime::parse_from_rfc3339(&raw)
                    .map(|at| at.with_timezone(&Utc))
                    .map_err(|_| "end: must be an RFC 3339 timestamp".to_owned())
            })
            .transpose();
        match (interval, end) {
            (Ok(interval), Ok(end)) => Ok(Self { interval, end }),
            (interval, end) => Err(validation_error([interval.err(), end.err()])),
        }
    }
}

impl From<Market> for MarketRead {
    fn from(market: Market) -> Self {
        Self {
            description: market.description(),
            base: market.id.base().to_owned(),
            quote: market.id.quote().to_owned(),
            id: market.id.as_str().to_owned(),
            base_name: market.base_name,
            quote_name: market.quote_name,
            price_increment: market.price_increment,
        }
    }
}

impl From<Candle> for CandleRead {
    fn from(c: Candle) -> Self {
        Self {
            time: c.time.timestamp(),
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
            volume: c.volume,
        }
    }
}

impl From<MarketStats> for MarketStatsRead {
    fn from(stats: MarketStats) -> Self {
        Self {
            change: stats.change(),
            change_percent: stats.change_percent(),
            open: stats.open,
            high: stats.high,
            low: stats.low,
            last: stats.last,
            volume: stats.volume,
        }
    }
}

pub fn parse_product_id(raw: &str) -> Result<ProductId, DomainError> {
    ProductId::parse(raw).map_err(DomainError::Validation)
}

fn non_empty(value: Option<String>) -> Option<String> {
    value.map(|v| v.trim().to_owned()).filter(|v| !v.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list_query(quote: Option<&str>, q: Option<&str>) -> MarketListQuery {
        MarketListQuery { quote: quote.map(str::to_owned), q: q.map(str::to_owned) }
    }

    #[test]
    fn list_query_normalizes_and_drops_blanks() {
        let query = MarketQuery::try_from(list_query(Some(" usd "), Some("  "))).expect("valid");

        assert_eq!(query, MarketQuery { quote: Some("USD".into()), text: None });
    }

    #[test]
    fn list_query_reports_every_invalid_field() {
        let long = "x".repeat(MAX_SEARCH_LEN + 1);
        let Err(DomainError::Validation(message)) =
            MarketQuery::try_from(list_query(Some("US D"), Some(&long)))
        else {
            panic!("expected validation error");
        };

        assert!(message.contains("quote:") && message.contains("q:"), "{message}");
    }

    #[test]
    fn candle_query_defaults_and_parses() {
        let defaults = CandleRequest::try_from(CandleQuery::default()).expect("defaults");
        let explicit = CandleRequest::try_from(CandleQuery {
            interval: Some("15m".into()),
            end: Some("2026-11-29T00:00:00+07:00".into()),
        })
        .expect("valid");

        assert_eq!(defaults, CandleRequest { interval: Interval::DEFAULT, end: None });
        assert_eq!(explicit.interval, Interval::M15);
        assert_eq!(explicit.end.map(|e| e.to_rfc3339()), Some("2026-11-28T17:00:00+00:00".into()));
    }

    #[test]
    fn candle_query_rejects_bad_interval_and_end() {
        let Err(DomainError::Validation(message)) = CandleRequest::try_from(CandleQuery {
            interval: Some("4h".into()),
            end: Some("yesterday".into()),
        }) else {
            panic!("expected validation error");
        };

        assert!(message.contains("interval:") && message.contains("end:"), "{message}");
    }
}
