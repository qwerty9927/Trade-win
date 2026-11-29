//! A market symbol (e.g. `BTCUSD`, `BITSTAMP:BTCUSD`) and symbol-list rules.

use std::collections::HashSet;

pub const MAX_SYMBOLS: usize = 200;
const MAX_SYMBOL_LEN: usize = 32;
const SYMBOL_PUNCTUATION: &[u8] = b":._-";

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Symbol(String);

impl Symbol {
    /// Trims and upper-cases; `None` unless 1-32 chars of A-Z, 0-9 or `: . _ -`.
    pub fn parse(raw: &str) -> Option<Self> {
        let symbol = raw.trim().to_ascii_uppercase();
        is_valid(&symbol).then_some(Self(symbol))
    }

    pub fn into_inner(self) -> String {
        self.0
    }
}

fn is_valid(symbol: &str) -> bool {
    (1..=MAX_SYMBOL_LEN).contains(&symbol.len())
        && symbol.bytes().all(|b| b.is_ascii_alphanumeric() || SYMBOL_PUNCTUATION.contains(&b))
}

/// Parses a symbol list: at most `MAX_SYMBOLS`, every entry valid (the first bad index is
/// reported), duplicates removed keeping first occurrence. The error is a field-level message.
pub fn parse_symbols(raw: &[String]) -> Result<Vec<String>, String> {
    if raw.len() > MAX_SYMBOLS {
        return Err(format!("symbols: at most {MAX_SYMBOLS} allowed"));
    }
    let symbols = raw
        .iter()
        .enumerate()
        .map(|(index, value)| {
            Symbol::parse(value).ok_or_else(|| {
                format!("symbols.{index}: must be 1-{MAX_SYMBOL_LEN} chars of A-Z, 0-9 or : . _ -")
            })
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(dedupe(symbols.into_iter().map(Symbol::into_inner)))
}

fn dedupe(symbols: impl Iterator<Item = String>) -> Vec<String> {
    let mut seen = HashSet::new();
    symbols.filter(|s| seen.insert(s.clone())).collect()
}
