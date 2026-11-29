"""Application-wide infrastructure errors. HTTP mapping lives in `api.error_response`."""


class AppError(Exception):
    """Base exception for infrastructure and external dependency failures."""


class DatabaseError(AppError):
    """Storage failure. Infrastructure adapters convert driver exceptions into this."""


class UpstreamError(AppError):
    """External market data provider failure (timeout, non-2xx, malformed body)."""


class CapacityError(AppError):
    """A configured concurrency limit (e.g. live viewers) has been reached."""
