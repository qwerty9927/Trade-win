mod common;

use std::sync::{Arc, atomic::Ordering};

use axum::http::{Method, StatusCode};
use common::{API, FakeMarketDataProvider, send, test_app, test_app_with_markets};
use serde_json::json;

fn url(suffix: &str) -> String {
    format!("{API}/markets{suffix}")
}

#[tokio::test]
async fn lists_markets_sorted_with_descriptions() {
    let (status, body) = send(&test_app(true), Method::GET, &url(""), None).await;

    assert_eq!(status, StatusCode::OK);
    let ids: Vec<_> =
        body["data"].as_array().expect("array").iter().map(|m| m["id"].clone()).collect();
    assert_eq!(ids, vec![json!("BTC-USD"), json!("ETH-EUR"), json!("ETH-USD"), json!("SOL-USD")]);
    assert_eq!(
        body["data"][0],
        json!({
            "id": "BTC-USD", "base": "BTC", "quote": "USD", "base_name": "Bitcoin",
            "quote_name": "US Dollar", "description": "Bitcoin / US Dollar",
            "price_increment": "0.01"
        })
    );
}

#[tokio::test]
async fn filters_markets_by_quote_and_search_text() {
    let app = test_app(true);

    let (_, by_quote) = send(&app, Method::GET, &url("?quote=eur"), None).await;
    let (_, by_text) = send(&app, Method::GET, &url("?q=ether&quote=USD"), None).await;

    assert_eq!(by_quote["data"].as_array().map(Vec::len), Some(1));
    assert_eq!(by_quote["data"][0]["id"], "ETH-EUR");
    assert_eq!(by_text["data"].as_array().map(Vec::len), Some(1));
    assert_eq!(by_text["data"][0]["id"], "ETH-USD");
}

#[tokio::test]
async fn rejects_invalid_list_filters() {
    let app = test_app(true);

    let (bad_quote, body) = send(&app, Method::GET, &url("?quote=U%24D"), None).await;
    let (unknown_param, _) = send(&app, Method::GET, &url("?page=1"), None).await;

    assert_eq!(bad_quote, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["success"], false);
    assert_eq!(unknown_param, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn gets_one_market_case_insensitively() {
    let (status, body) = send(&test_app(true), Method::GET, &url("/btc-usd"), None).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["data"]["id"], "BTC-USD");
}

#[tokio::test]
async fn unknown_market_is_404_and_malformed_id_is_422() {
    let app = test_app(true);

    let (unknown, body) = send(&app, Method::GET, &url("/DOGE-JPY/candles"), None).await;
    let (malformed, _) = send(&app, Method::GET, &url("/BTCUSD/stats"), None).await;

    assert_eq!(unknown, StatusCode::NOT_FOUND);
    assert_eq!(body["error"], "Market 'DOGE-JPY' not found");
    assert_eq!(malformed, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn returns_candles_with_string_decimals_oldest_first() {
    let (status, body) =
        send(&test_app(true), Method::GET, &url("/BTC-USD/candles?interval=15m"), None).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body["data"],
        json!([
            { "time": 1_795_824_000, "open": "100", "high": "110", "low": "90", "close": "105", "volume": "1.5" },
            { "time": 1_795_824_900, "open": "100", "high": "110", "low": "90", "close": "95.5", "volume": "1.5" }
        ])
    );
}

#[tokio::test]
async fn rejects_unsupported_interval_and_bad_end() {
    let app = test_app(true);

    let (status, body) =
        send(&app, Method::GET, &url("/BTC-USD/candles?interval=4h&end=tomorrow"), None).await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    let error = body["error"].as_str().unwrap_or_default();
    assert!(error.contains("interval:") && error.contains("end:"), "{error}");
}

#[tokio::test]
async fn returns_stats_with_change() {
    let (status, body) = send(&test_app(true), Method::GET, &url("/ETH-EUR/stats"), None).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["data"]["last"], "190");
    assert_eq!(body["data"]["change"], "-10");
    assert_eq!(body["data"]["change_percent"], "-5.00");
}

#[tokio::test]
async fn provider_failure_is_enveloped_502_without_internals() {
    let app = test_app_with_markets(true, Arc::new(FakeMarketDataProvider::failing()));

    let (status, body) = send(&app, Method::GET, &url(""), None).await;

    assert_eq!(status, StatusCode::BAD_GATEWAY);
    assert_eq!(body["success"], false);
    assert_eq!(body["error"], "Market data provider unavailable");
}

#[tokio::test]
async fn failed_market_list_is_not_retried_on_every_request() {
    let provider = Arc::new(FakeMarketDataProvider::failing());
    let app = test_app_with_markets(true, provider.clone());

    let (first, _) = send(&app, Method::GET, &url(""), None).await;
    let (second, body) = send(&app, Method::GET, &url("/BTC-USD/candles"), None).await;

    assert_eq!((first, second), (StatusCode::BAD_GATEWAY, StatusCode::BAD_GATEWAY));
    assert_eq!(body["error"], "Market data provider unavailable");
    assert_eq!(provider.list_calls.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn stats_are_cached_briefly_per_market() {
    let provider = Arc::new(FakeMarketDataProvider::default());
    let app = test_app_with_markets(true, provider.clone());

    for path in ["/BTC-USD/stats", "/btc-usd/stats", "/ETH-USD/stats"] {
        let (status, _) = send(&app, Method::GET, &url(path), None).await;
        assert_eq!(status, StatusCode::OK, "{path}");
    }

    assert_eq!(provider.stats_calls.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn market_list_is_cached_between_requests() {
    let provider = Arc::new(FakeMarketDataProvider::default());
    let app = test_app_with_markets(true, provider.clone());

    for path in ["", "/BTC-USD", "/BTC-USD/candles", "/ETH-USD/stats"] {
        let (status, _) = send(&app, Method::GET, &url(path), None).await;
        assert_eq!(status, StatusCode::OK, "{path}");
    }

    assert_eq!(provider.list_calls.load(Ordering::SeqCst), 1);
}
