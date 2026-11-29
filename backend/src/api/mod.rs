//! HTTP layer: routing, middleware, handlers, request/response DTOs.

pub mod dto;
pub mod error_response;
pub mod extractors;
pub mod handlers;
pub mod routes;
pub mod state;

pub mod middleware {
    pub mod cors;
}
