//! Domain layer: entities and rules, free of HTTP and storage concerns.

pub mod errors;

pub mod entities {
    pub mod market;
    pub mod watchlist;
}

pub mod value_objects {
    pub mod interval;
    pub mod product_id;
    pub mod symbol;
    pub mod watchlist_name;

    pub use interval::Interval;
    pub use product_id::{ProductId, is_code};
    pub use symbol::{MAX_SYMBOLS, Symbol, parse_symbols};
    pub use watchlist_name::{MAX_NAME_LEN, WatchlistName};
}
