//! A market product id in `BASE-QUOTE` form, e.g. `BTC-USD`.

use std::fmt;

const MAX_CODE_LEN: usize = 12;

#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct ProductId(String);

impl ProductId {
    /// Trims and upper-cases. The error is a field-level message (`"product_id: ..."`).
    pub fn parse(raw: &str) -> Result<Self, String> {
        let id = raw.trim().to_ascii_uppercase();
        let valid = id.split_once('-').is_some_and(|(base, quote)| is_code(base) && is_code(quote));
        if valid {
            Ok(Self(id))
        } else {
            Err("product_id: must look like BASE-QUOTE, e.g. BTC-USD".to_owned())
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn base(&self) -> &str {
        self.0.split_once('-').map_or("", |(base, _)| base)
    }

    pub fn quote(&self) -> &str {
        self.0.split_once('-').map_or("", |(_, quote)| quote)
    }
}

impl fmt::Display for ProductId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

/// A currency code such as `BTC` or `USDC`: 1-12 ASCII letters or digits.
pub fn is_code(code: &str) -> bool {
    (1..=MAX_CODE_LEN).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_alphanumeric())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_and_splits() {
        let id = ProductId::parse(" btc-usd ").expect("valid");

        assert_eq!(id.as_str(), "BTC-USD");
        assert_eq!((id.base(), id.quote()), ("BTC", "USD"));
        assert_eq!(id.to_string(), "BTC-USD");
    }

    #[test]
    fn rejects_malformed_ids() {
        for raw in
            ["", "BTC", "BTC-", "-USD", "BTC-USD-X", "BTC_USD", "BTC-U$D", "ABCDEFGHIJKLM-USD"]
        {
            assert!(ProductId::parse(raw).is_err(), "{raw:?} should be rejected");
        }
    }
}
