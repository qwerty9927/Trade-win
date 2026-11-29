//! Candle interval. Limited to the sizes the market data provider serves natively.

use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Interval {
    M1,
    M5,
    M15,
    H1,
    H6,
    D1,
}

impl Interval {
    pub const ALL: [Self; 6] = [Self::M1, Self::M5, Self::M15, Self::H1, Self::H6, Self::D1];
    pub const DEFAULT: Self = Self::H1;

    /// Accepts `1m 5m 15m 1h 6h 1d` (case-insensitive). The error is a field-level message.
    pub fn parse(raw: &str) -> Result<Self, String> {
        let wanted = raw.trim().to_ascii_lowercase();
        Self::ALL.into_iter().find(|interval| interval.as_str() == wanted).ok_or_else(|| {
            let allowed: Vec<_> = Self::ALL.iter().map(|i| i.as_str()).collect();
            format!("interval: must be one of {}", allowed.join(", "))
        })
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::M1 => "1m",
            Self::M5 => "5m",
            Self::M15 => "15m",
            Self::H1 => "1h",
            Self::H6 => "6h",
            Self::D1 => "1d",
        }
    }

    pub fn seconds(self) -> i64 {
        match self {
            Self::M1 => 60,
            Self::M5 => 300,
            Self::M15 => 900,
            Self::H1 => 3_600,
            Self::H6 => 21_600,
            Self::D1 => 86_400,
        }
    }
}

impl fmt::Display for Interval {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_every_supported_interval() {
        for interval in Interval::ALL {
            assert_eq!(Interval::parse(interval.as_str()), Ok(interval));
        }
        assert_eq!(Interval::parse(" 1H "), Ok(Interval::H1));
        assert_eq!(Interval::H6.seconds(), 21_600);
    }

    #[test]
    fn rejects_unsupported_intervals() {
        let err = Interval::parse("4h").expect_err("unsupported");

        assert!(err.starts_with("interval: must be one of 1m, 5m"), "{err}");
    }
}
