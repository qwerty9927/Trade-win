//! Market data domain types: tradable markets, candles and 24h statistics.

use chrono::{DateTime, Utc};
use rust_decimal::Decimal;

use crate::domain::value_objects::ProductId;

const PERCENT_SCALE: u32 = 2;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Market {
    pub id: ProductId,
    pub base_name: String,
    pub quote_name: String,
    /// Smallest price step, e.g. `0.01`.
    pub price_increment: Decimal,
}

impl Market {
    /// "Bitcoin / United States Dollar".
    pub fn description(&self) -> String {
        format!("{} / {}", self.base_name, self.quote_name)
    }
}

/// Filter for the market list. Both fields are already normalized (upper-case quote,
/// lower-case query).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MarketQuery {
    pub quote: Option<String>,
    pub text: Option<String>,
}

impl MarketQuery {
    pub fn matches(&self, market: &Market) -> bool {
        let quote_ok = self.quote.as_deref().is_none_or(|quote| market.id.quote() == quote);
        let text_ok = self.text.as_deref().is_none_or(|text| {
            market.id.as_str().to_ascii_lowercase().contains(text)
                || market.base_name.to_lowercase().contains(text)
        });
        quote_ok && text_ok
    }

    /// Sort key: exact base-currency matches first, then by id.
    pub fn rank<'a>(&self, market: &'a Market) -> (bool, &'a str) {
        let exact =
            self.text.as_deref().is_some_and(|text| market.id.base().eq_ignore_ascii_case(text));
        (!exact, market.id.as_str())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Candle {
    /// Start of the bucket.
    pub time: DateTime<Utc>,
    pub open: Decimal,
    pub high: Decimal,
    pub low: Decimal,
    pub close: Decimal,
    pub volume: Decimal,
}

/// Rolling 24h statistics for one market.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarketStats {
    pub open: Decimal,
    pub high: Decimal,
    pub low: Decimal,
    pub last: Decimal,
    pub volume: Decimal,
}

impl MarketStats {
    pub fn change(&self) -> Decimal {
        self.last - self.open
    }

    /// Percent change over 24h, rounded to 2 dp; zero when there is no opening price.
    pub fn change_percent(&self) -> Decimal {
        if self.open.is_zero() {
            return Decimal::ZERO;
        }
        (self.change() / self.open * Decimal::ONE_HUNDRED).round_dp(PERCENT_SCALE)
    }
}

#[cfg(test)]
mod tests {
    use std::str::FromStr;

    use super::*;

    fn dec(value: &str) -> Decimal {
        Decimal::from_str(value).expect("decimal")
    }

    fn market(id: &str, base_name: &str) -> Market {
        Market {
            id: ProductId::parse(id).expect("id"),
            base_name: base_name.to_owned(),
            quote_name: "US Dollar".to_owned(),
            price_increment: dec("0.01"),
        }
    }

    #[test]
    fn query_filters_by_quote_and_text() {
        let btc = market("BTC-USD", "Bitcoin");
        let query = |quote: Option<&str>, text: Option<&str>| MarketQuery {
            quote: quote.map(str::to_owned),
            text: text.map(str::to_owned),
        };

        assert!(query(None, None).matches(&btc));
        assert!(query(Some("USD"), Some("bitc")).matches(&btc));
        assert!(query(None, Some("btc-u")).matches(&btc));
        assert!(!query(Some("EUR"), None).matches(&btc));
        assert!(!query(None, Some("eth")).matches(&btc));
    }

    #[test]
    fn rank_puts_exact_base_match_first() {
        let query = MarketQuery { quote: None, text: Some("btc".to_owned()) };
        let wbtc = market("WBTC-BTC", "Wrapped Bitcoin");
        let btc = market("BTC-USD", "Bitcoin");

        assert!(query.rank(&btc) < query.rank(&wbtc));
        assert_eq!(btc.description(), "Bitcoin / US Dollar");
    }

    #[test]
    fn stats_change_and_percent() {
        let stats = MarketStats {
            open: dec("59873.32"),
            high: dec("60200"),
            low: dec("58895"),
            last: dec("59320.00"),
            volume: dec("8412.37"),
        };

        assert_eq!(stats.change(), dec("-553.32"));
        assert_eq!(stats.change_percent(), dec("-0.92"));
        assert_eq!(MarketStats { open: Decimal::ZERO, ..stats }.change_percent(), Decimal::ZERO);
    }
}
