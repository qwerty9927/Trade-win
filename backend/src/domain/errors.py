"""Business-rule failures, independent of HTTP and storage."""

from shared.helpers import sanitize_identifier


class DomainError(Exception):
    """Base exception for domain rule violations."""


class NotFoundError(DomainError):
    """Requested domain aggregate or resource does not exist."""

    @classmethod
    def watchlist_not_found(cls, watchlist_id: str) -> "NotFoundError":
        """Build a 404 domain error with a sanitized watchlist identifier."""
        safe_id = sanitize_identifier(watchlist_id)
        return cls(f"Watchlist '{safe_id}' not found")

    @classmethod
    def market_not_found(cls, market_id: str) -> "NotFoundError":
        """Build a 404 domain error with a sanitized market product identifier."""
        safe_id = sanitize_identifier(market_id)
        return cls(f"Market '{safe_id}' not found")

    @classmethod
    def drawing_not_found(cls, drawing_id: str) -> "NotFoundError":
        """Build a 404 domain error with a sanitized drawing identifier."""
        safe_id = sanitize_identifier(drawing_id)
        return cls(f"Drawing '{safe_id}' not found")

    @classmethod
    def fill_not_found(cls, trade_id: str) -> "NotFoundError":
        """Build a 404 domain error with a sanitized fill trade identifier."""
        safe_id = sanitize_identifier(trade_id)
        return cls(f"Fill '{safe_id}' not found")


class ConflictError(DomainError):
    """Operation conflicts with existing domain state (e.g., duplicate name)."""

    @classmethod
    def watchlist_name_taken(cls, name: str) -> "ConflictError":
        """Build a 409 domain error with a sanitized watchlist name."""
        safe_name = sanitize_identifier(name)
        return cls(f"Watchlist named '{safe_name}' already exists")

    @classmethod
    def fill_trade_id_taken(cls, trade_id: str) -> "ConflictError":
        """Build a 409 error for a trade id already recorded with different trade data."""
        safe_id = sanitize_identifier(trade_id)
        return cls(f"Fill '{safe_id}' already exists with different trade data")

    @classmethod
    def sell_exceeds_position(cls, trade_id: str) -> "ConflictError":
        """Build a 409 error for a sell larger than the position held at that time."""
        safe_id = sanitize_identifier(trade_id)
        return cls(
            f"Fill '{safe_id}' sells more than the open position; record the missing buys first"
        )


class ValidationError(DomainError):
    """Input violates domain value or structural constraints."""
