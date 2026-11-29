//! Trade-win API: Axum + MongoDB, layered as
//! `api` → `application` (services, use cases, ports) → `domain`, with `infrastructure`
//! adapters implementing the ports and `shared` cross-cutting types.

pub mod api;
pub mod application;
pub mod config;
pub mod domain;
pub mod infrastructure;
pub mod shared;

pub use api::routes::create_app;
