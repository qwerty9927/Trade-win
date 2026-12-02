"""Settings loaded from environment variables (and `.env` in development)."""

import ipaddress
import json
import os
from collections.abc import Callable, Sequence
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, field_validator

from shared.helpers import strip_to_none

API_PREFIX = "/api/v1"

MAX_COLLECTOR_LOOKBACK_DAYS = 365
MIN_COLLECTOR_INTERVAL_SECS = 10
MAX_COLLECTOR_INTERVAL_SECS = 3600
MAX_COLLECTOR_PRODUCTS = 200
_TRUE_FLAGS = frozenset({"1", "true", "yes", "on"})
_FALSE_FLAGS = frozenset({"0", "false", "no", "off"})
_LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
MAX_PORT = 65_535
MS_PER_SECOND = 1000.0


class Settings(BaseModel):
    """Validated runtime settings."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    bind_addr: str
    mongodb_url: str
    mongodb_db_name: str
    mongodb_server_selection_timeout_ms: int
    cors_origins: list[str]
    coinbase_rest_url: str
    market_data_timeout_ms: int
    markets_cache_ttl_secs: int
    coinbase_ws_url: str
    live_max_viewers: int
    live_max_viewers_per_client: int
    collector_enabled: bool
    collector_interval_secs: int
    collector_max_products: int
    collector_lookback_days: int
    log_level: str

    @classmethod
    def from_env(cls) -> "Settings":
        """Load settings from `os.environ`."""
        return cls.from_lookup(os.environ.get)

    @classmethod
    def from_lookup(cls, lookup: Callable[[str], str | None]) -> "Settings":
        """Build settings from a key lookup callable so tests need not mutate `os.environ`."""
        bind_addr = _require_value(lookup, "BIND_ADDR")
        _parse_bind_addr(bind_addr)

        timeout_ms = _parse_positive_int(
            _require_value(lookup, "MONGODB_SERVER_SELECTION_TIMEOUT_MS"),
            "MONGODB_SERVER_SELECTION_TIMEOUT_MS",
        )
        cors_origins = _parse_cors_origins(_require_value(lookup, "CORS_ORIGINS"))
        coinbase_rest_url = _require_value(lookup, "COINBASE_REST_URL")
        market_timeout_ms = _parse_positive_int(
            _require_value(lookup, "MARKET_DATA_TIMEOUT_MS"),
            "MARKET_DATA_TIMEOUT_MS",
        )
        cache_ttl_secs = _parse_positive_int(
            _require_value(lookup, "MARKETS_CACHE_TTL_SECS"),
            "MARKETS_CACHE_TTL_SECS",
        )
        live_max_viewers = _parse_positive_int(
            _require_value(lookup, "LIVE_MAX_VIEWERS"),
            "LIVE_MAX_VIEWERS",
        )
        per_client = _parse_positive_int(
            _require_value(lookup, "LIVE_MAX_VIEWERS_PER_CLIENT"),
            "LIVE_MAX_VIEWERS_PER_CLIENT",
        )
        return cls(
            bind_addr=bind_addr,
            collector_enabled=_parse_flag(
                _require_value(lookup, "COLLECTOR_ENABLED"),
                "COLLECTOR_ENABLED",
            ),
            collector_interval_secs=_parse_positive_int(
                _require_value(lookup, "COLLECTOR_INTERVAL_SECS"),
                "COLLECTOR_INTERVAL_SECS",
            ),
            collector_max_products=_parse_positive_int(
                _require_value(lookup, "COLLECTOR_MAX_PRODUCTS"),
                "COLLECTOR_MAX_PRODUCTS",
            ),
            collector_lookback_days=_parse_positive_int(
                _require_value(lookup, "COLLECTOR_LOOKBACK_DAYS"),
                "COLLECTOR_LOOKBACK_DAYS",
            ),
            coinbase_ws_url=_require_value(lookup, "COINBASE_WS_URL"),
            live_max_viewers=live_max_viewers,
            live_max_viewers_per_client=per_client,
            mongodb_url=_require_value(lookup, "MONGODB_URL"),
            mongodb_db_name=_require_value(lookup, "MONGODB_DB_NAME"),
            mongodb_server_selection_timeout_ms=timeout_ms,
            cors_origins=cors_origins,
            coinbase_rest_url=coinbase_rest_url,
            market_data_timeout_ms=market_timeout_ms,
            markets_cache_ttl_secs=cache_ttl_secs,
            log_level=_require_value(lookup, "LOG_LEVEL"),
        )

    @property
    def host(self) -> str:
        """Return the parsed bind IP address."""
        host, _ = _parse_bind_addr(self.bind_addr)
        return host

    @property
    def port(self) -> int:
        """Return the parsed bind TCP port."""
        _, port = _parse_bind_addr(self.bind_addr)
        return port

    @property
    def market_data_timeout_secs(self) -> float:
        """Return external market data HTTP timeout in seconds."""
        return self.market_data_timeout_ms / MS_PER_SECOND

    @property
    def markets_cache_ttl(self) -> float:
        """Return market catalogue cache TTL in seconds."""
        return float(self.markets_cache_ttl_secs)

    @field_validator("bind_addr")
    @classmethod
    def _validate_bind_addr(cls, value: str) -> str:
        _parse_bind_addr(value)
        return value

    @field_validator(
        "mongodb_server_selection_timeout_ms",
        "market_data_timeout_ms",
        "markets_cache_ttl_secs",
        "live_max_viewers",
        "live_max_viewers_per_client",
        "collector_interval_secs",
        "collector_max_products",
        "collector_lookback_days",
    )
    @classmethod
    def _validate_positive(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("must be > 0")
        return value

    @field_validator("collector_lookback_days")
    @classmethod
    def _validate_lookback(cls, value: int) -> int:
        if value > MAX_COLLECTOR_LOOKBACK_DAYS:
            raise ValueError(
                f"COLLECTOR_LOOKBACK_DAYS must be at most {MAX_COLLECTOR_LOOKBACK_DAYS}"
            )
        return value

    @field_validator("collector_interval_secs")
    @classmethod
    def _validate_collector_interval(cls, value: int) -> int:
        if not MIN_COLLECTOR_INTERVAL_SECS <= value <= MAX_COLLECTOR_INTERVAL_SECS:
            raise ValueError(
                "COLLECTOR_INTERVAL_SECS must be between "
                f"{MIN_COLLECTOR_INTERVAL_SECS} and {MAX_COLLECTOR_INTERVAL_SECS}"
            )
        return value

    @field_validator("collector_max_products")
    @classmethod
    def _validate_collector_products(cls, value: int) -> int:
        if value > MAX_COLLECTOR_PRODUCTS:
            raise ValueError(f"COLLECTOR_MAX_PRODUCTS must be at most {MAX_COLLECTOR_PRODUCTS}")
        return value

    @field_validator("cors_origins")
    @classmethod
    def _validate_cors_origins(cls, origins: list[str]) -> list[str]:
        return validate_cors_origins(origins)

    @field_validator("coinbase_rest_url")
    @classmethod
    def _validate_coinbase_url(cls, value: str) -> str:
        parts = urlsplit(value)

        if (
            parts.scheme not in ("http", "https")
            or not parts.hostname
            or parts.username is not None
            or parts.password is not None
        ):
            raise ValueError("COINBASE_REST_URL must be a valid http(s) URL without credentials")
        return value

    @field_validator("coinbase_ws_url")
    @classmethod
    def _validate_coinbase_ws_url(cls, value: str) -> str:
        parts = urlsplit(value)

        if (
            parts.scheme not in ("ws", "wss")
            or not parts.hostname
            or parts.username is not None
            or parts.password is not None
        ):
            raise ValueError("COINBASE_WS_URL must be a valid ws(s) URL without credentials")

        if parts.scheme == "ws" and parts.hostname not in _LOCAL_HOSTS:
            raise ValueError("COINBASE_WS_URL must use wss:// unless it points at localhost")
        return value


def validate_cors_origins(origins: Sequence[str]) -> list[str]:
    """Validate that every CORS origin is an explicit http(s) origin without `*` or `null`."""
    origin_list = list(origins)

    for origin in origin_list:
        if "*" in origin or origin.lower() == "null":
            raise ValueError('CORS_ORIGINS must list explicit origins, not "*" or "null"')
        parts = urlsplit(origin)

        if (
            parts.scheme not in ("http", "https")
            or not parts.hostname
            or parts.path != ""
            or parts.query != ""
            or parts.fragment != ""
            or parts.username is not None
            or parts.password is not None
        ):
            raise ValueError(f"invalid CORS origin: {origin}")
    return origin_list


def _require_value(lookup: Callable[[str], str | None], key: str) -> str:
    cleaned = strip_to_none(lookup(key))

    if cleaned is None:
        raise ValueError(f"{key} environment variable is required")
    return cleaned


def _parse_positive_int(raw: str, key: str) -> int:
    try:
        parsed = int(raw)
    except ValueError as exc:
        raise ValueError(f"{key} must be a positive integer") from exc

    if parsed <= 0:
        raise ValueError(f"{key} must be > 0")
    return parsed


def _parse_flag(raw: str, key: str) -> bool:
    lowered = raw.lower()

    if lowered in _TRUE_FLAGS:
        return True

    if lowered in _FALSE_FLAGS:
        return False
    raise ValueError(f"{key} must be true or false")


def _parse_bind_addr(raw: str) -> tuple[str, int]:
    if raw.startswith("["):
        host_part, sep, port_str = raw[1:].partition("]:")
    else:
        if raw.count(":") != 1:
            raise ValueError("BIND_ADDR must be host:port, e.g. 127.0.0.1:8000")
        host_part, sep, port_str = raw.partition(":")

    if not sep or not host_part:
        raise ValueError("BIND_ADDR must be host:port, e.g. 127.0.0.1:8000")

    try:
        ipaddress.ip_address(host_part)
        port = int(port_str)
    except ValueError as exc:
        raise ValueError("BIND_ADDR must be host:port, e.g. 127.0.0.1:8000") from exc

    if not (0 <= port <= MAX_PORT):
        raise ValueError(f"BIND_ADDR port must be between 0 and {MAX_PORT}")
    return host_part, port


def _parse_cors_origins(raw: str) -> list[str]:
    try:
        parsed: object = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError("CORS_ORIGINS must be a JSON array of strings") from exc

    if not isinstance(parsed, list) or not all(isinstance(item, str) for item in parsed):
        raise ValueError("CORS_ORIGINS must be a JSON array of strings")
    return validate_cors_origins(parsed)
