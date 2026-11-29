//! MongoDB implementation of `WatchlistRepository`.

use async_trait::async_trait;
use bson::serde_helpers::chrono_datetime_as_bson_datetime;
use chrono::{DateTime, Utc};
use futures::TryStreamExt;
use mongodb::{
    Collection, Database,
    bson::{Document, doc, oid::ObjectId},
    error::{ErrorKind, WriteFailure},
    options::ReturnDocument,
};
use serde::{Deserialize, Serialize};

use crate::{
    application::ports::WatchlistRepository,
    domain::{
        entities::watchlist::{NewWatchlist, Watchlist, WatchlistChanges},
        errors::DomainError,
    },
    infrastructure::database::WATCHLIST_COLLECTION,
    shared::errors::AppError,
};

const DUPLICATE_KEY_CODE: i32 = 11000;

#[derive(Debug, Serialize, Deserialize)]
struct WatchlistDocument {
    #[serde(rename = "_id")]
    id: ObjectId,
    name: String,
    #[serde(default)]
    symbols: Vec<String>,
    #[serde(with = "chrono_datetime_as_bson_datetime")]
    created_at: DateTime<Utc>,
    #[serde(with = "chrono_datetime_as_bson_datetime")]
    updated_at: DateTime<Utc>,
}

impl From<WatchlistDocument> for Watchlist {
    fn from(doc: WatchlistDocument) -> Self {
        Self {
            id: doc.id.to_hex(),
            name: doc.name,
            symbols: doc.symbols,
            created_at: doc.created_at,
            updated_at: doc.updated_at,
        }
    }
}

pub struct MongoWatchlistRepository {
    collection: Collection<WatchlistDocument>,
}

impl MongoWatchlistRepository {
    pub fn new(db: &Database) -> Self {
        Self { collection: db.collection(WATCHLIST_COLLECTION) }
    }
}

/// BSON dates have millisecond precision; truncate so returned values match stored ones.
fn now() -> DateTime<Utc> {
    bson::DateTime::now().to_chrono()
}

fn parse_id(id: &str) -> Option<ObjectId> {
    ObjectId::parse_str(id).ok()
}

fn is_duplicate_key(err: &mongodb::error::Error) -> bool {
    match err.kind.as_ref() {
        ErrorKind::Write(WriteFailure::WriteError(write)) => write.code == DUPLICATE_KEY_CODE,
        ErrorKind::Command(command) => command.code == DUPLICATE_KEY_CODE,
        _ => false,
    }
}

fn set_document(changes: &WatchlistChanges) -> Document {
    let fields = [
        changes.name.as_ref().map(|name| ("name", bson::Bson::from(name.as_str()))),
        changes.symbols.as_ref().map(|symbols| ("symbols", bson::Bson::from(symbols.clone()))),
        Some(("updated_at", bson::Bson::DateTime(now().into()))),
    ];
    fields.into_iter().flatten().map(|(k, v)| (k.to_owned(), v)).collect()
}

#[async_trait]
impl WatchlistRepository for MongoWatchlistRepository {
    async fn list_page(&self, skip: u64, limit: u64) -> Result<(Vec<Watchlist>, u64), AppError> {
        let limit = i64::try_from(limit).unwrap_or(i64::MAX);
        let cursor = self
            .collection
            .find(doc! {})
            .sort(doc! { "created_at": -1 })
            .skip(skip)
            .limit(limit)
            .await?;
        let documents: Vec<WatchlistDocument> = cursor.try_collect().await?;
        let total = self.collection.count_documents(doc! {}).await?;
        Ok((documents.into_iter().map(Watchlist::from).collect(), total))
    }

    async fn get(&self, id: &str) -> Result<Option<Watchlist>, AppError> {
        let Some(oid) = parse_id(id) else { return Ok(None) };
        Ok(self.collection.find_one(doc! { "_id": oid }).await?.map(Watchlist::from))
    }

    async fn create(&self, new: NewWatchlist) -> Result<Watchlist, AppError> {
        let timestamp = now();
        let document = WatchlistDocument {
            id: ObjectId::new(),
            name: new.name,
            symbols: new.symbols,
            created_at: timestamp,
            updated_at: timestamp,
        };
        match self.collection.insert_one(&document).await {
            Ok(_) => Ok(document.into()),
            Err(err) if is_duplicate_key(&err) => {
                Err(DomainError::watchlist_name_taken(&document.name).into())
            }
            Err(err) => Err(err.into()),
        }
    }

    async fn update(
        &self,
        id: &str,
        changes: WatchlistChanges,
    ) -> Result<Option<Watchlist>, AppError> {
        let Some(oid) = parse_id(id) else { return Ok(None) };
        let result = self
            .collection
            .find_one_and_update(doc! { "_id": oid }, doc! { "$set": set_document(&changes) })
            .return_document(ReturnDocument::After)
            .await;
        match result {
            Ok(document) => Ok(document.map(Watchlist::from)),
            Err(err) if is_duplicate_key(&err) => {
                Err(DomainError::watchlist_name_taken(changes.name.as_deref().unwrap_or_default())
                    .into())
            }
            Err(err) => Err(err.into()),
        }
    }

    async fn delete(&self, id: &str) -> Result<bool, AppError> {
        let Some(oid) = parse_id(id) else { return Ok(false) };
        Ok(self.collection.delete_one(doc! { "_id": oid }).await?.deleted_count == 1)
    }
}
