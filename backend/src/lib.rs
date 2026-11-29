//! Trade-win API: Axum + MongoDB, layered as
//! `api` → `application` (services, use cases, ports) → `domain`, with `infrastructure`
//! adapters implementing the ports and `shared` cross-cutting types.

pub mod api;
pub mod application;
pub mod config;
pub mod domain;
pub mod infrastructure;
pub mod shared;

use std::sync::Arc;

use anyhow::{Context, Result};
use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

pub use api::routes::create_app;
use api::state::AppState;
use application::{
    ports::{MarketDataProvider, WatchlistRepository},
    services::{MarketService, WatchlistService},
    use_cases::CreateWatchlist,
};
use config::Settings;
use infrastructure::{
    database::{self, MongoHealth},
    external::CoinbaseClient,
    repositories::MongoWatchlistRepository,
};

const DEFAULT_LOG_FILTER: &str = "info,tower_http=info";

/// Initializes configuration, database, services, and runs the HTTP server until shutdown.
pub async fn run() -> Result<()> {
    load_dotenv()?;
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new(DEFAULT_LOG_FILTER)),
        )
        .init();

    let settings = Settings::from_env()?;
    let db = database::connect(&settings).await?;
    if let Err(err) = database::ensure_indexes(&db).await {
        // Keep serving so /health can report the outage instead of crash-looping.
        tracing::error!(error = %err, "MongoDB unavailable at startup; indexes not ensured");
    }

    let repository: Arc<dyn WatchlistRepository> = Arc::new(MongoWatchlistRepository::new(&db));
    let provider: Arc<dyn MarketDataProvider> =
        Arc::new(CoinbaseClient::new(&settings.coinbase_rest_url, settings.market_data_timeout)?);
    let state = AppState {
        markets: MarketService::new(provider, settings.markets_cache_ttl),
        watchlists: WatchlistService::new(Arc::clone(&repository)),
        create_watchlist: CreateWatchlist::new(repository),
        database_health: Arc::new(MongoHealth::new(db)),
    };
    let app = create_app(state, &settings.cors_origins)?;

    let listener = TcpListener::bind(settings.bind_addr)
        .await
        .with_context(|| format!("failed to bind {}", settings.bind_addr))?;
    tracing::info!(addr = %settings.bind_addr, "listening");
    axum::serve(listener, app).with_graceful_shutdown(shutdown_signal()).await?;
    Ok(())
}

fn load_dotenv() -> Result<()> {
    match dotenvy::dotenv() {
        Err(err) if !err.not_found() => Err(err).context("failed to parse .env"),
        _ => Ok(()),
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        if let Err(err) = tokio::signal::ctrl_c().await {
            tracing::error!(error = %err, "failed to listen for Ctrl+C");
        }
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut signal) => {
                signal.recv().await;
            }
            Err(err) => tracing::error!(error = %err, "failed to listen for SIGTERM"),
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
    tracing::info!("shutting down");
}
