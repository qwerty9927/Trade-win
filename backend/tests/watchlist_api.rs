mod common;

use axum::{
    Router,
    http::{Method, StatusCode},
};
use common::{API, send, test_app};
use serde_json::{Value, json};

fn url(suffix: &str) -> String {
    format!("{API}/watchlists{suffix}")
}

async fn create(app: &Router, name: &str, symbols: &[&str]) -> Value {
    let (status, body) =
        send(app, Method::POST, &url(""), Some(json!({ "name": name, "symbols": symbols }))).await;
    assert_eq!(status, StatusCode::CREATED, "{body}");
    body["data"].clone()
}

#[tokio::test]
async fn create_normalizes_and_dedupes_symbols() {
    let app = test_app(true);

    let data = create(&app, "Crypto", &[" btcusd ", "BITSTAMP:BTCUSD", "BTCUSD"]).await;

    assert_eq!(data["symbols"], json!(["BTCUSD", "BITSTAMP:BTCUSD"]));
    assert_eq!(data["id"].as_str().map(str::len), Some(24));
}

#[tokio::test]
async fn create_rejects_invalid_payload_with_envelope() {
    let app = test_app(true);

    let (status, body) =
        send(&app, Method::POST, &url(""), Some(json!({ "name": "", "symbols": ["bad symbol!"] })))
            .await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["success"], false);
    let error = body["error"].as_str().unwrap_or_default();
    assert!(error.contains("name:") && error.contains("symbols.0:"), "{error}");
}

#[tokio::test]
async fn create_rejects_malformed_json_and_unknown_fields() {
    let app = test_app(true);

    let (missing_name, _) =
        send(&app, Method::POST, &url(""), Some(json!({ "symbols": [] }))).await;
    let (unknown_field, body) =
        send(&app, Method::POST, &url(""), Some(json!({ "name": "x", "owner": "me" }))).await;

    assert_eq!(missing_name, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(unknown_field, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["success"], false);
}

#[tokio::test]
async fn create_duplicate_name_returns_conflict() {
    let app = test_app(true);
    create(&app, "Dup", &[]).await;

    let (status, body) = send(&app, Method::POST, &url(""), Some(json!({ "name": "Dup" }))).await;

    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["error"], "Watchlist named 'Dup' already exists");
}

#[tokio::test]
async fn list_paginates_newest_first_with_meta() {
    let app = test_app(true);
    for i in 0..3 {
        create(&app, &format!("List {i}"), &[]).await;
    }

    let (status, body) = send(&app, Method::GET, &url("?page=2&limit=2"), None).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["data"].as_array().map(Vec::len), Some(1));
    assert_eq!(body["data"][0]["name"], "List 0");
    assert_eq!(body["meta"], json!({ "total": 3, "page": 2, "limit": 2 }));
}

#[tokio::test]
async fn list_rejects_bad_pagination() {
    let app = test_app(true);

    let (over_max, _) = send(&app, Method::GET, &url("?limit=101"), None).await;
    let (not_a_number, body) = send(&app, Method::GET, &url("?page=abc"), None).await;

    assert_eq!(over_max, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(not_a_number, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["success"], false);
}

#[tokio::test]
async fn get_update_delete_roundtrip() {
    let app = test_app(true);
    let created = create(&app, "Crypto", &["btcusd"]).await;
    let item = url(&format!("/{}", created["id"].as_str().unwrap_or_default()));

    let (_, fetched) = send(&app, Method::GET, &item, None).await;
    assert_eq!(fetched["data"]["name"], "Crypto");

    let (_, patched) =
        send(&app, Method::PATCH, &item, Some(json!({ "symbols": ["ethusd"] }))).await;
    assert_eq!(patched["data"]["symbols"], json!(["ETHUSD"]));
    assert_eq!(patched["data"]["name"], "Crypto");

    let (_, unchanged) = send(&app, Method::PATCH, &item, Some(json!({}))).await;
    assert_eq!(unchanged["data"]["symbols"], json!(["ETHUSD"]));

    let (deleted, body) = send(&app, Method::DELETE, &item, None).await;
    assert_eq!((deleted, body), (StatusCode::NO_CONTENT, Value::Null));
    assert_eq!(send(&app, Method::GET, &item, None).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn rename_to_taken_name_returns_conflict() {
    let app = test_app(true);
    create(&app, "A", &[]).await;
    let b = create(&app, "B", &[]).await;
    let item = url(&format!("/{}", b["id"].as_str().unwrap_or_default()));

    let (status, _) = send(&app, Method::PATCH, &item, Some(json!({ "name": "A" }))).await;

    assert_eq!(status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn missing_watchlist_returns_404() {
    let app = test_app(true);
    let missing = url("/does-not-exist");

    assert_eq!(send(&app, Method::GET, &missing, None).await.0, StatusCode::NOT_FOUND);
    assert_eq!(
        send(&app, Method::PATCH, &missing, Some(json!({ "name": "x" }))).await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(send(&app, Method::DELETE, &missing, None).await.0, StatusCode::NOT_FOUND);
}
