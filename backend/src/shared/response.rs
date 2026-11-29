//! Shared response envelope `{success, data, error, meta}` and pagination.

use serde::{Deserialize, Serialize};

pub const DEFAULT_PAGE_SIZE: u64 = 20;
pub const MAX_PAGE_SIZE: u64 = 100;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct PageMeta {
    pub total: u64,
    pub page: u64,
    pub limit: u64,
}

#[derive(Debug, Serialize)]
pub struct ApiResponse<T> {
    pub success: bool,
    pub data: Option<T>,
    pub error: Option<String>,
    pub meta: Option<PageMeta>,
}

impl<T> ApiResponse<T> {
    pub fn ok(data: T) -> Self {
        Self { success: true, data: Some(data), error: None, meta: None }
    }

    pub fn ok_with_meta(data: T, meta: PageMeta) -> Self {
        Self { meta: Some(meta), ..Self::ok(data) }
    }
}

impl ApiResponse<()> {
    pub fn fail(message: impl Into<String>) -> Self {
        Self { success: false, data: None, error: Some(message.into()), meta: None }
    }
}

/// A validated page request (`page >= 1`, `1 <= limit <= MAX_PAGE_SIZE`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pagination {
    pub page: u64,
    pub limit: u64,
}

impl Pagination {
    pub fn skip(self) -> u64 {
        (self.page - 1).saturating_mul(self.limit)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skip_is_offset_of_page() {
        assert_eq!(Pagination { page: 1, limit: 10 }.skip(), 0);
        assert_eq!(Pagination { page: 3, limit: 10 }.skip(), 20);
    }
}
