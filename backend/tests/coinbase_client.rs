//! `CoinbaseClient` against a mock server serving real captured Coinbase responses.

use std::time::Duration;

use tradewin_backend::{
    application::ports::MarketDataProvider,
    domain::value_objects::{Interval, ProductId},
    infrastructure::external::CoinbaseClient,
    shared::errors::AppError,
};
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{header_regex, method, path, query_param},
};

const PRODUCTS: &str = include_str!("fixtures/coinbase/products.json");
const CURRENCIES: &str = include_str!("fixtures/coinbase/currencies.json");
const CANDLES: &str = include_str!("fixtures/coinbase/candles_btc_usd_1h.json");
const STATS: &str = include_str!("fixtures/coinbase/stats_btc_usd.json");

fn json_body(body: &str) -> ResponseTemplate {
    ResponseTemplate::new(200).set_body_raw(body, "application/json")
}

async fn mount(server: &MockServer, route: &str, response: ResponseTemplate) {
    Mock::given(method("GET")).and(path(route)).respond_with(response).mount(server).await;
}

fn client(server: &MockServer, timeout: Duration) -> CoinbaseClient {
    CoinbaseClient::new(&server.uri(), timeout).expect("client")
}

fn btc_usd() -> ProductId {
    ProductId::parse("BTC-USD").expect("id")
}

#[tokio::test]
async fn lists_online_markets_with_names_and_sends_user_agent() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/products"))
        .and(header_regex("user-agent", "^tradewin-backend/"))
        .respond_with(json_body(PRODUCTS))
        .mount(&server)
        .await;
    mount(&server, "/currencies", json_body(CURRENCIES)).await;

    let markets = client(&server, Duration::from_secs(2)).list_markets().await.expect("markets");

    let ids: Vec<_> = markets.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(ids, vec!["ETH-USD", "ETH-EUR", "BTC-USD"]);
    assert_eq!(markets[1].quote_name, "Euro");
}

#[tokio::test]
async fn fetches_candles_with_granularity_oldest_first() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/products/BTC-USD/candles"))
        .and(query_param("granularity", "3600"))
        .respond_with(json_body(CANDLES))
        .mount(&server)
        .await;

    let candles = client(&server, Duration::from_secs(2))
        .get_candles(&btc_usd(), Interval::H1, None)
        .await
        .expect("candles");

    assert_eq!(candles.len(), 5);
    assert!(candles.windows(2).all(|pair| pair[0].time < pair[1].time));
}

#[tokio::test]
async fn fetches_stats() {
    let server = MockServer::start().await;
    mount(&server, "/products/BTC-USD/stats", json_body(STATS)).await;

    let stats = client(&server, Duration::from_secs(2)).get_stats(&btc_usd()).await.expect("stats");

    assert_eq!(stats.last.to_string(), "59422.2");
}

#[tokio::test]
async fn error_status_maps_to_upstream() {
    let server = MockServer::start().await;
    mount(&server, "/products/BTC-USD/stats", ResponseTemplate::new(429)).await;

    let result = client(&server, Duration::from_secs(2)).get_stats(&btc_usd()).await;

    assert!(matches!(result, Err(AppError::Upstream(_))), "{result:?}");
}

#[tokio::test]
async fn malformed_body_maps_to_upstream() {
    let server = MockServer::start().await;
    mount(&server, "/products/BTC-USD/candles", json_body(r#"{"message":"oops"}"#)).await;

    let result =
        client(&server, Duration::from_secs(2)).get_candles(&btc_usd(), Interval::M1, None).await;

    assert!(matches!(result, Err(AppError::Upstream(_))), "{result:?}");
}

#[tokio::test]
async fn slow_response_times_out_as_upstream() {
    let server = MockServer::start().await;
    mount(
        &server,
        "/products/BTC-USD/stats",
        json_body(STATS).set_delay(Duration::from_millis(500)),
    )
    .await;

    let result = client(&server, Duration::from_millis(100)).get_stats(&btc_usd()).await;

    assert!(matches!(result, Err(AppError::Upstream(_))), "{result:?}");
}
