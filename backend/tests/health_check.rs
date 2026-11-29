mod common;

use axum::http::{Method, StatusCode};
use common::{API, send, test_app};

#[tokio::test]
async fn health_is_ok_when_database_is_up() {
    let (status, body) = send(&test_app(true), Method::GET, &format!("{API}/health"), None).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["success"], true);
    assert_eq!(body["data"]["database"], "up");
}

#[tokio::test]
async fn health_is_degraded_when_database_is_down() {
    let (status, body) = send(&test_app(false), Method::GET, &format!("{API}/health"), None).await;

    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["success"], false);
    assert_eq!(body["data"]["status"], "degraded");
    assert_eq!(body["error"], "Database unreachable");
}

#[tokio::test]
async fn unknown_route_returns_enveloped_404() {
    let (status, body) = send(&test_app(true), Method::GET, "/nope", None).await;

    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body["success"], false);
    assert_eq!(body["error"], "Route not found");
}
