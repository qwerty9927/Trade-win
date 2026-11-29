"""Unit tests for configuration settings loading and validation."""

import pytest

from config.settings import (
    DEFAULT_BIND_ADDR,
    DEFAULT_COINBASE_REST_URL,
    DEFAULT_COINBASE_WS_URL,
    DEFAULT_DB_NAME,
    Settings,
)


def test_uses_defaults_when_env_is_empty() -> None:
    settings = _settings_from({})

    assert settings.bind_addr == DEFAULT_BIND_ADDR
    assert settings.host == "127.0.0.1"
    assert settings.port == 8000
    assert settings.mongodb_db_name == DEFAULT_DB_NAME
    assert settings.cors_origins == ["http://localhost:3000"]
    assert settings.mongodb_server_selection_timeout_secs == 5.0
    assert settings.coinbase_rest_url == DEFAULT_COINBASE_REST_URL
    assert settings.market_data_timeout_secs == 10.0
    assert settings.markets_cache_ttl == 3600.0
    assert settings.coinbase_ws_url == DEFAULT_COINBASE_WS_URL
    assert settings.live_max_viewers == 100


def test_reads_and_validates_live_feed_settings() -> None:
    settings = _settings_from({"COINBASE_WS_URL": "ws://127.0.0.1:9000", "LIVE_MAX_VIEWERS": "5"})

    assert (settings.coinbase_ws_url, settings.live_max_viewers) == ("ws://127.0.0.1:9000", 5)
    for bad in (
        {"COINBASE_WS_URL": "https://ws-feed.exchange.coinbase.com"},
        {"COINBASE_WS_URL": "wss://user:pass@ws.example.com"},
        {"COINBASE_WS_URL": "ws://ws.example.com"},
        {"LIVE_MAX_VIEWERS": "0"},
        {"LIVE_MAX_VIEWERS_PER_CLIENT": "-1"},
    ):
        with pytest.raises(ValueError):
            _settings_from(bad)


def test_collector_is_off_by_default_and_reads_overrides() -> None:
    defaults = _settings_from({})
    assert defaults.collector_enabled is False
    assert defaults.collector_interval_secs == 60
    assert defaults.collector_max_products == 50
    assert defaults.collector_lookback_days == 7

    settings = _settings_from(
        {
            "COLLECTOR_ENABLED": "TRUE",
            "COLLECTOR_INTERVAL_SECS": "30",
            "COLLECTOR_MAX_PRODUCTS": "5",
            "COLLECTOR_LOOKBACK_DAYS": "2",
        }
    )
    assert settings.collector_enabled is True
    assert (settings.collector_interval_secs, settings.collector_max_products) == (30, 5)
    assert settings.collector_lookback_days == 2
    for raw in ("false", "0", "no"):
        assert _settings_from({"COLLECTOR_ENABLED": raw}).collector_enabled is False
    for flag in ("1", "yes", "on", "true"):
        assert _settings_from({"COLLECTOR_ENABLED": flag}).collector_enabled is True


def test_rejects_invalid_collector_settings() -> None:
    for bad in (
        {"COLLECTOR_ENABLED": "maybe"},
        {"COLLECTOR_INTERVAL_SECS": "0"},
        {"COLLECTOR_MAX_PRODUCTS": "-1"},
        {"COLLECTOR_LOOKBACK_DAYS": "x"},
        {"COLLECTOR_LOOKBACK_DAYS": "400"},
        {"COLLECTOR_INTERVAL_SECS": "5"},
        {"COLLECTOR_INTERVAL_SECS": "7200"},
        {"COLLECTOR_MAX_PRODUCTS": "201"},
    ):
        with pytest.raises(ValueError):
            _settings_from(bad)


def test_rejects_invalid_market_data_settings() -> None:
    with pytest.raises(ValueError):
        _settings_from({"COINBASE_REST_URL": "ftp://x"})
    with pytest.raises(ValueError):
        _settings_from({"COINBASE_REST_URL": "https://user:pass@api.example.com"})
    with pytest.raises(ValueError):
        _settings_from({"MARKET_DATA_TIMEOUT_MS": "0"})
    with pytest.raises(ValueError):
        _settings_from({"MARKETS_CACHE_TTL_SECS": "soon"})


def test_reads_overrides() -> None:
    settings = _settings_from(
        {
            "BIND_ADDR": "0.0.0.0:9000",
            "CORS_ORIGINS": '["https://app.example.com"]',
            "MONGODB_DB_NAME": "other",
        }
    )

    assert settings.host == "0.0.0.0"
    assert settings.port == 9000
    assert settings.cors_origins == ["https://app.example.com"]
    assert settings.mongodb_db_name == "other"


def test_rejects_invalid_values() -> None:
    with pytest.raises(ValueError):
        _settings_from({"BIND_ADDR": "nope"})
    with pytest.raises(ValueError):
        _settings_from({"MONGODB_SERVER_SELECTION_TIMEOUT_MS": "0"})
    with pytest.raises(ValueError):
        _settings_from({"CORS_ORIGINS": "http://x"})
    with pytest.raises(ValueError):
        _settings_from({"CORS_ORIGINS": '["*"]'})
    with pytest.raises(ValueError):
        _settings_from({"CORS_ORIGINS": '["null"]'})
    with pytest.raises(ValueError):
        _settings_from({"CORS_ORIGINS": '["https://app.example.com/path"]'})


def _settings_from(pairs: dict[str, str]) -> Settings:
    return Settings.from_lookup(pairs.get)
