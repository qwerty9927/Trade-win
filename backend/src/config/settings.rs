//! Settings loaded from environment variables (and `.env` in development).

use std::{net::SocketAddr, time::Duration};

use anyhow::{Context, Result, ensure};

pub const API_PREFIX: &str = "/api/v1";

const DEFAULT_BIND_ADDR: &str = "127.0.0.1:8000";
const DEFAULT_MONGODB_URL: &str = "mongodb://localhost:27017";
const DEFAULT_DB_NAME: &str = "tradewin";
const DEFAULT_SERVER_SELECTION_TIMEOUT_MS: &str = "5000";
const DEFAULT_CORS_ORIGINS: &str = r#"["http://localhost:3000"]"#;
const DEFAULT_COINBASE_REST_URL: &str = "https://api.exchange.coinbase.com";
const DEFAULT_MARKET_DATA_TIMEOUT_MS: &str = "10000";
const DEFAULT_MARKETS_CACHE_TTL_SECS: &str = "3600";

#[derive(Debug, Clone)]
pub struct Settings {
    pub bind_addr: SocketAddr,
    pub mongodb_url: String,
    pub mongodb_db_name: String,
    pub mongodb_server_selection_timeout: Duration,
    pub cors_origins: Vec<String>,
    pub coinbase_rest_url: String,
    pub market_data_timeout: Duration,
    pub markets_cache_ttl: Duration,
}

impl Settings {
    pub fn from_env() -> Result<Self> {
        Self::from_lookup(|key| std::env::var(key).ok())
    }

    /// Builds settings from any key lookup, so tests don't touch process env.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Result<Self> {
        let get = |key: &str, default: &str| {
            lookup(key)
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty())
                .unwrap_or_else(|| default.to_owned())
        };

        let bind_addr = get("BIND_ADDR", DEFAULT_BIND_ADDR)
            .parse()
            .context("BIND_ADDR must be host:port, e.g. 127.0.0.1:8000")?;
        let timeout_ms: u64 =
            get("MONGODB_SERVER_SELECTION_TIMEOUT_MS", DEFAULT_SERVER_SELECTION_TIMEOUT_MS)
                .parse()
                .context("MONGODB_SERVER_SELECTION_TIMEOUT_MS must be a positive integer")?;
        ensure!(timeout_ms > 0, "MONGODB_SERVER_SELECTION_TIMEOUT_MS must be > 0");
        let cors_origins: Vec<String> =
            serde_json::from_str(&get("CORS_ORIGINS", DEFAULT_CORS_ORIGINS))
                .context("CORS_ORIGINS must be a JSON array of strings")?;
        ensure!(
            !cors_origins.iter().any(|origin| origin == "*"),
            "CORS_ORIGINS must list explicit origins, not \"*\""
        );
        let coinbase_rest_url = get("COINBASE_REST_URL", DEFAULT_COINBASE_REST_URL);
        ensure!(
            coinbase_rest_url.starts_with("https://") || coinbase_rest_url.starts_with("http://"),
            "COINBASE_REST_URL must be an http(s) URL"
        );
        let market_timeout_ms = positive(
            &get("MARKET_DATA_TIMEOUT_MS", DEFAULT_MARKET_DATA_TIMEOUT_MS),
            "MARKET_DATA_TIMEOUT_MS",
        )?;
        let cache_ttl_secs = positive(
            &get("MARKETS_CACHE_TTL_SECS", DEFAULT_MARKETS_CACHE_TTL_SECS),
            "MARKETS_CACHE_TTL_SECS",
        )?;

        Ok(Self {
            bind_addr,
            mongodb_url: get("MONGODB_URL", DEFAULT_MONGODB_URL),
            mongodb_db_name: get("MONGODB_DB_NAME", DEFAULT_DB_NAME),
            mongodb_server_selection_timeout: Duration::from_millis(timeout_ms),
            cors_origins,
            coinbase_rest_url,
            market_data_timeout: Duration::from_millis(market_timeout_ms),
            markets_cache_ttl: Duration::from_secs(cache_ttl_secs),
        })
    }
}

fn positive(value: &str, key: &str) -> Result<u64> {
    let parsed: u64 = value.parse().with_context(|| format!("{key} must be a positive integer"))?;
    ensure!(parsed > 0, "{key} must be > 0");
    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    fn settings_from(pairs: &[(&str, &str)]) -> Result<Settings> {
        let map: HashMap<String, String> =
            pairs.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect();
        Settings::from_lookup(|key| map.get(key).cloned())
    }

    #[test]
    fn uses_defaults_when_env_is_empty() {
        let settings = settings_from(&[]).expect("defaults are valid");

        assert_eq!(settings.bind_addr.to_string(), DEFAULT_BIND_ADDR);
        assert_eq!(settings.mongodb_db_name, DEFAULT_DB_NAME);
        assert_eq!(settings.cors_origins, vec!["http://localhost:3000"]);
        assert_eq!(settings.mongodb_server_selection_timeout, Duration::from_millis(5000));
        assert_eq!(settings.coinbase_rest_url, DEFAULT_COINBASE_REST_URL);
        assert_eq!(settings.market_data_timeout, Duration::from_secs(10));
        assert_eq!(settings.markets_cache_ttl, Duration::from_secs(3600));
    }

    #[test]
    fn rejects_invalid_market_data_settings() {
        assert!(settings_from(&[("COINBASE_REST_URL", "ftp://x")]).is_err());
        assert!(settings_from(&[("MARKET_DATA_TIMEOUT_MS", "0")]).is_err());
        assert!(settings_from(&[("MARKETS_CACHE_TTL_SECS", "soon")]).is_err());
    }

    #[test]
    fn reads_overrides() {
        let settings = settings_from(&[
            ("BIND_ADDR", "0.0.0.0:9000"),
            ("CORS_ORIGINS", r#"["https://app.example.com"]"#),
            ("MONGODB_DB_NAME", "other"),
        ])
        .expect("overrides are valid");

        assert_eq!(settings.bind_addr.port(), 9000);
        assert_eq!(settings.cors_origins, vec!["https://app.example.com"]);
        assert_eq!(settings.mongodb_db_name, "other");
    }

    #[test]
    fn rejects_invalid_values() {
        assert!(settings_from(&[("BIND_ADDR", "nope")]).is_err());
        assert!(settings_from(&[("MONGODB_SERVER_SELECTION_TIMEOUT_MS", "0")]).is_err());
        assert!(settings_from(&[("CORS_ORIGINS", "http://x")]).is_err());
        assert!(settings_from(&[("CORS_ORIGINS", r#"["*"]"#)]).is_err());
    }
}
