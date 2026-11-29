//! MongoDB connection, index setup, and health check.

use anyhow::{Context, Result};
use async_trait::async_trait;
use mongodb::{
    Client, Database, IndexModel,
    bson::{Document, doc},
    options::{ClientOptions, IndexOptions},
};

use crate::{application::ports::DatabaseHealth, config::Settings, shared::errors::AppError};

const APP_NAME: &str = "tradewin-backend";
pub const WATCHLIST_COLLECTION: &str = "watchlists";

impl From<mongodb::error::Error> for AppError {
    fn from(err: mongodb::error::Error) -> Self {
        Self::Database(Box::new(err))
    }
}

/// Creates a lazily-connecting client; no network I/O happens until first use.
pub async fn connect(settings: &Settings) -> Result<Database> {
    let mut options =
        ClientOptions::parse(&settings.mongodb_url).await.context("MONGODB_URL is invalid")?;
    options.server_selection_timeout = Some(settings.mongodb_server_selection_timeout);
    options.app_name = Some(APP_NAME.to_owned());
    let client = Client::with_options(options).context("failed to build MongoDB client")?;
    Ok(client.database(&settings.mongodb_db_name))
}

pub async fn ensure_indexes(db: &Database) -> mongodb::error::Result<()> {
    let unique_name = IndexModel::builder()
        .keys(doc! { "name": 1 })
        .options(IndexOptions::builder().unique(true).build())
        .build();
    db.collection::<Document>(WATCHLIST_COLLECTION).create_index(unique_name).await?;
    Ok(())
}

pub struct MongoHealth {
    db: Database,
}

impl MongoHealth {
    pub fn new(db: Database) -> Self {
        Self { db }
    }
}

#[async_trait]
impl DatabaseHealth for MongoHealth {
    async fn ping(&self) -> bool {
        match self.db.run_command(doc! { "ping": 1 }).await {
            Ok(_) => true,
            Err(err) => {
                tracing::warn!(error = %err, "MongoDB ping failed");
                false
            }
        }
    }
}
