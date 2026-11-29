//! Request/response schemas and their validation into domain inputs. Watchlists live here;
//! market schemas are in the `market` submodule.

pub mod market;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::{
    domain::{
        entities::watchlist::{NewWatchlist, Watchlist, WatchlistChanges},
        errors::DomainError,
        value_objects::{WatchlistName, parse_symbols},
    },
    shared::response::{DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, Pagination},
};

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WatchlistCreate {
    pub name: String,
    #[serde(default)]
    pub symbols: Vec<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WatchlistUpdate {
    pub name: Option<String>,
    pub symbols: Option<Vec<String>>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PageQuery {
    pub page: Option<u64>,
    pub limit: Option<u64>,
}

#[derive(Debug, Serialize)]
pub struct WatchlistRead {
    pub id: String,
    pub name: String,
    pub symbols: Vec<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl TryFrom<PageQuery> for Pagination {
    type Error = DomainError;

    fn try_from(query: PageQuery) -> Result<Self, Self::Error> {
        let page = query.page.unwrap_or(1);
        let limit = query.limit.unwrap_or(DEFAULT_PAGE_SIZE);
        if page < 1 {
            return Err(DomainError::Validation("page: must be >= 1".to_owned()));
        }
        if !(1..=MAX_PAGE_SIZE).contains(&limit) {
            return Err(DomainError::Validation(format!(
                "limit: must be between 1 and {MAX_PAGE_SIZE}"
            )));
        }
        Ok(Self { page, limit })
    }
}

impl From<Watchlist> for WatchlistRead {
    fn from(w: Watchlist) -> Self {
        Self {
            id: w.id,
            name: w.name,
            symbols: w.symbols,
            created_at: w.created_at,
            updated_at: w.updated_at,
        }
    }
}

impl TryFrom<WatchlistCreate> for NewWatchlist {
    type Error = DomainError;

    fn try_from(input: WatchlistCreate) -> Result<Self, Self::Error> {
        match (
            WatchlistName::parse(&input.name).map(WatchlistName::into_inner),
            parse_symbols(&input.symbols),
        ) {
            (Ok(name), Ok(symbols)) => Ok(Self { name, symbols }),
            (name, symbols) => Err(validation_error([name.err(), symbols.err()])),
        }
    }
}

impl TryFrom<WatchlistUpdate> for WatchlistChanges {
    type Error = DomainError;

    fn try_from(input: WatchlistUpdate) -> Result<Self, Self::Error> {
        let name = input
            .name
            .as_deref()
            .map(|name| WatchlistName::parse(name).map(WatchlistName::into_inner))
            .transpose();
        let symbols = input.symbols.as_deref().map(parse_symbols).transpose();
        match (name, symbols) {
            (Ok(name), Ok(symbols)) => Ok(Self { name, symbols }),
            (name, symbols) => Err(validation_error([name.err(), symbols.err()])),
        }
    }
}

fn validation_error(errors: impl IntoIterator<Item = Option<String>>) -> DomainError {
    DomainError::Validation(errors.into_iter().flatten().collect::<Vec<_>>().join("; "))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::value_objects::{MAX_NAME_LEN, MAX_SYMBOLS};

    fn create(name: &str, symbols: &[&str]) -> WatchlistCreate {
        WatchlistCreate {
            name: name.to_owned(),
            symbols: symbols.iter().map(|s| (*s).to_owned()).collect(),
        }
    }

    #[test]
    fn create_normalizes_name_and_symbols() {
        let new =
            NewWatchlist::try_from(create("  Crypto ", &[" btcusd ", "BITSTAMP:BTCUSD", "BTCUSD"]))
                .expect("valid input");

        assert_eq!(new.name, "Crypto");
        assert_eq!(new.symbols, vec!["BTCUSD", "BITSTAMP:BTCUSD"]);
    }

    #[test]
    fn create_reports_every_invalid_field() {
        let Err(DomainError::Validation(message)) =
            NewWatchlist::try_from(create(" ", &["ok", "bad symbol!"]))
        else {
            panic!("expected validation error");
        };

        assert!(message.contains("name:"), "{message}");
        assert!(message.contains("symbols.1:"), "{message}");
    }

    #[test]
    fn create_rejects_too_many_symbols_and_long_names() {
        let many: Vec<String> = (0..=MAX_SYMBOLS).map(|i| format!("S{i}")).collect();
        let too_many = WatchlistCreate { name: "x".to_owned(), symbols: many };
        let long_name = create(&"n".repeat(MAX_NAME_LEN + 1), &[]);

        assert!(NewWatchlist::try_from(too_many).is_err());
        assert!(NewWatchlist::try_from(long_name).is_err());
    }

    #[test]
    fn update_only_validates_present_fields() {
        let changes = WatchlistChanges::try_from(WatchlistUpdate {
            name: None,
            symbols: Some(vec!["eth".into()]),
        })
        .expect("valid input");

        assert_eq!(changes, WatchlistChanges { name: None, symbols: Some(vec!["ETH".into()]) });
        assert!(
            WatchlistChanges::try_from(WatchlistUpdate::default())
                .expect("empty is valid")
                .is_empty()
        );
        assert!(
            WatchlistChanges::try_from(WatchlistUpdate {
                name: Some(String::new()),
                symbols: None
            })
            .is_err()
        );
    }

    #[test]
    fn pagination_defaults() {
        let pagination = Pagination::try_from(PageQuery::default()).expect("defaults are valid");

        assert_eq!(pagination, Pagination { page: 1, limit: DEFAULT_PAGE_SIZE });
    }

    #[test]
    fn pagination_rejects_out_of_range() {
        assert!(Pagination::try_from(PageQuery { page: Some(0), limit: None }).is_err());
        assert!(Pagination::try_from(PageQuery { page: None, limit: Some(0) }).is_err());
        assert!(
            Pagination::try_from(PageQuery { page: None, limit: Some(MAX_PAGE_SIZE + 1) }).is_err()
        );
    }
}
