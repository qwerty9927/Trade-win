"""Framework-free pagination constants and value object."""

from dataclasses import dataclass

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
MAX_PAGE = 100_000


@dataclass(frozen=True, slots=True)
class Pagination:
    """Validated page request (`1 <= page <= MAX_PAGE`, `1 <= limit <= MAX_PAGE_SIZE`)."""

    page: int
    limit: int

    def skip(self) -> int:
        """Return zero-based record offset for the requested page."""
        return (self.page - 1) * self.limit
