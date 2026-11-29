//! Integration tests against a real MongoDB.
//! Run with: `MONGODB_TEST_URL=mongodb://localhost:27017 cargo test -- --ignored`

use std::time::Duration;

use tradewin_backend::{
    application::ports::{DatabaseHealth, WatchlistRepository},
    config::Settings,
    domain::{
        entities::watchlist::{NewWatchlist, WatchlistChanges},
        errors::DomainError,
    },
    infrastructure::{
        database::{self, MongoHealth},
        repositories::MongoWatchlistRepository,
    },
    shared::errors::AppError,
};

const IGNORE_REASON: &str = "needs MongoDB; set MONGODB_TEST_URL and run with --ignored";

async fn with_repository<F, Fut>(test: F)
where
    F: FnOnce(MongoWatchlistRepository) -> Fut,
    Fut: Future<Output = ()>,
{
    let url = std::env::var("MONGODB_TEST_URL").expect(IGNORE_REASON);
    let db_name = format!("test_{}", bson::oid::ObjectId::new().to_hex());
    let settings = Settings {
        mongodb_url: url,
        mongodb_db_name: db_name,
        mongodb_server_selection_timeout: Duration::from_secs(3),
        ..Settings::from_lookup(|_| None).expect("defaults")
    };
    let db = database::connect(&settings).await.expect("client");
    assert!(MongoHealth::new(db.clone()).ping().await, "MongoDB not reachable");
    database::ensure_indexes(&db).await.expect("indexes");

    test(MongoWatchlistRepository::new(&db)).await;

    db.drop().await.expect("drop test database");
}

fn new(name: &str, symbols: &[&str]) -> NewWatchlist {
    NewWatchlist {
        name: name.to_owned(),
        symbols: symbols.iter().map(|s| (*s).to_owned()).collect(),
    }
}

#[tokio::test]
#[ignore = "needs MongoDB; set MONGODB_TEST_URL and run with --ignored"]
async fn crud_roundtrip() {
    with_repository(|repo| async move {
        let created = repo.create(new("Majors", &["BTCUSD"])).await.expect("create");

        assert_eq!(repo.get(&created.id).await.expect("get"), Some(created.clone()));
        let changes =
            WatchlistChanges { symbols: Some(vec!["ETHUSD".into()]), ..Default::default() };
        let updated = repo.update(&created.id, changes).await.expect("update").expect("exists");
        assert_eq!(updated.symbols, vec!["ETHUSD"]);
        let (items, total) = repo.list_page(0, 10).await.expect("list");
        assert_eq!((items.len(), total), (1, 1));
        assert!(repo.delete(&created.id).await.expect("delete"));
        assert_eq!(repo.get(&created.id).await.expect("get"), None);
    })
    .await;
}

#[tokio::test]
#[ignore = "needs MongoDB; set MONGODB_TEST_URL and run with --ignored"]
async fn duplicate_names_conflict_on_create_and_rename() {
    with_repository(|repo| async move {
        repo.create(new("Same", &[])).await.expect("create");
        let other = repo.create(new("Other", &[])).await.expect("create");

        assert!(matches!(
            repo.create(new("Same", &[])).await,
            Err(AppError::Domain(DomainError::Conflict(_)))
        ));
        let rename = WatchlistChanges { name: Some("Same".into()), ..Default::default() };
        assert!(matches!(
            repo.update(&other.id, rename).await,
            Err(AppError::Domain(DomainError::Conflict(_)))
        ));
    })
    .await;
}

#[tokio::test]
#[ignore = "needs MongoDB; set MONGODB_TEST_URL and run with --ignored"]
async fn invalid_object_id_is_treated_as_missing() {
    with_repository(|repo| async move {
        assert_eq!(repo.get("nope").await.expect("get"), None);
        assert_eq!(repo.update("nope", WatchlistChanges::default()).await.expect("update"), None);
        assert!(!repo.delete("nope").await.expect("delete"));
    })
    .await;
}
