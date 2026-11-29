//! Coinbase Exchange wire formats and their mapping to domain types.

use std::collections::HashMap;

use chrono::DateTime;
use rust_decimal::Decimal;
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::Value;

use crate::domain::{
    entities::market::{Candle, Market, MarketStats},
    value_objects::ProductId,
};

const ONLINE: &str = "online";

#[derive(Debug, Deserialize)]
pub struct ProductWire {
    id: String,
    quote_increment: Decimal,
    status: String,
    #[serde(default)]
    trading_disabled: bool,
}

#[derive(Debug, Deserialize)]
pub struct CurrencyWire {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize)]
pub struct StatsWire {
    open: Decimal,
    high: Decimal,
    low: Decimal,
    last: Decimal,
    volume: Decimal,
}

/// `[time, low, high, open, close, volume]`: note the provider puts low/high before open.
#[derive(Debug, Deserialize)]
pub struct CandleWire(i64, Decimal, Decimal, Decimal, Decimal, Decimal);

/// Parses each row on its own so one malformed entry can't fail the whole list.
fn lenient<T: DeserializeOwned>(rows: Vec<Value>) -> impl Iterator<Item = T> {
    rows.into_iter().filter_map(|row| serde_json::from_value(row).ok())
}

/// Online, tradable products with human-readable currency names (falls back to the code).
/// Rows that don't match the expected shape are skipped.
pub fn to_markets(products: Vec<Value>, currencies: Vec<Value>) -> Vec<Market> {
    let names: HashMap<String, String> =
        lenient::<CurrencyWire>(currencies).map(|c| (c.id, c.name)).collect();
    let name_of = |code: &str| names.get(code).cloned().unwrap_or_else(|| code.to_owned());
    lenient::<ProductWire>(products)
        .filter(|product| product.status == ONLINE && !product.trading_disabled)
        .filter_map(|product| {
            let id = ProductId::parse(&product.id).ok()?;
            Some(Market {
                base_name: name_of(id.base()),
                quote_name: name_of(id.quote()),
                price_increment: product.quote_increment,
                id,
            })
        })
        .collect()
}

/// Oldest first, one candle per bucket; rows with impossible timestamps are dropped.
pub fn to_candles(rows: Vec<CandleWire>) -> Vec<Candle> {
    let mut candles: Vec<Candle> = rows
        .into_iter()
        .filter_map(|CandleWire(time, low, high, open, close, volume)| {
            Some(Candle {
                time: DateTime::from_timestamp(time, 0)?,
                open,
                high,
                low,
                close,
                volume,
            })
        })
        .collect();
    candles.sort_by_key(|candle| candle.time);
    candles.dedup_by_key(|candle| candle.time);
    candles
}

impl From<StatsWire> for MarketStats {
    fn from(wire: StatsWire) -> Self {
        Self {
            open: wire.open,
            high: wire.high,
            low: wire.low,
            last: wire.last,
            volume: wire.volume,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::str::FromStr;

    use super::*;

    const PRODUCTS: &str = include_str!("../../../../tests/fixtures/coinbase/products.json");
    const CURRENCIES: &str = include_str!("../../../../tests/fixtures/coinbase/currencies.json");
    const CANDLES: &str =
        include_str!("../../../../tests/fixtures/coinbase/candles_btc_usd_1h.json");
    const STATS: &str = include_str!("../../../../tests/fixtures/coinbase/stats_btc_usd.json");

    fn dec(value: &str) -> Decimal {
        Decimal::from_str(value).expect("decimal")
    }

    #[test]
    fn markets_keep_online_products_with_currency_names() {
        let markets = to_markets(
            serde_json::from_str(PRODUCTS).expect("products"),
            serde_json::from_str(CURRENCIES).expect("currencies"),
        );

        let ids: Vec<_> = markets.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, vec!["ETH-USD", "ETH-EUR", "BTC-USD"], "delisted pairs are dropped");
        let btc = markets.iter().find(|m| m.id.as_str() == "BTC-USD").expect("btc");
        assert_eq!(btc.description(), "Bitcoin / United States Dollar");
        assert_eq!(btc.price_increment, dec("0.01"));
    }

    #[test]
    fn unknown_currency_names_fall_back_to_the_code() {
        let products = serde_json::json!([
            { "id": "ZZZ-USD", "quote_increment": "0.1", "status": "online" }
        ]);

        let markets = to_markets(serde_json::from_value(products).expect("products"), vec![]);

        assert_eq!(markets[0].description(), "ZZZ / USD");
    }

    #[test]
    fn malformed_product_rows_are_skipped_not_fatal() {
        let products = serde_json::json!([
            { "id": "BAD-USD", "quote_increment": null, "status": "online" },
            { "id": "OK-USD", "quote_increment": "0.01", "status": "online" },
            "not an object"
        ]);

        let markets = to_markets(serde_json::from_value(products).expect("products"), vec![]);

        assert_eq!(markets.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(), vec!["OK-USD"]);
    }

    #[test]
    fn candles_are_reordered_to_ohlc_oldest_first() {
        let candles = to_candles(serde_json::from_str(CANDLES).expect("candles"));

        assert_eq!(candles.len(), 5);
        assert!(candles.windows(2).all(|pair| pair[0].time < pair[1].time));
        let first = &candles[0];
        assert_eq!(first.time.timestamp(), 1_795_824_000);
        assert_eq!(
            (first.open, first.high, first.low, first.close, first.volume),
            (
                dec("59858.49"),
                dec("59957.81"),
                dec("59832.62"),
                dec("59833.81"),
                dec("163.86620787")
            )
        );
    }

    #[test]
    fn duplicate_buckets_are_collapsed() {
        let rows =
            serde_json::json!([[60, 1, 2, 1, 2, 3], [60, 1, 2, 1, 2, 3], [0, 1, 1, 1, 1, 1]]);

        let candles = to_candles(serde_json::from_value(rows).expect("rows"));

        assert_eq!(candles.iter().map(|c| c.time.timestamp()).collect::<Vec<_>>(), vec![0, 60]);
    }

    #[test]
    fn stats_parse_string_decimals() {
        let stats = MarketStats::from(serde_json::from_str::<StatsWire>(STATS).expect("stats"));

        assert_eq!(stats.last, dec("59422.2"));
        assert_eq!(stats.volume, dec("3728.22078518"));
    }
}
