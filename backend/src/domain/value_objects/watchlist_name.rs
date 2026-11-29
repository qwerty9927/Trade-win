//! A watchlist name: trimmed, 1-64 characters.

pub const MAX_NAME_LEN: usize = 64;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WatchlistName(String);

impl WatchlistName {
    /// Parses a raw name. The error is a field-level message (`"name: ..."`).
    pub fn parse(raw: &str) -> Result<Self, String> {
        let name = raw.trim();
        if (1..=MAX_NAME_LEN).contains(&name.chars().count()) {
            Ok(Self(name.to_owned()))
        } else {
            Err(format!("name: must be 1-{MAX_NAME_LEN} characters"))
        }
    }

    pub fn into_inner(self) -> String {
        self.0
    }
}
