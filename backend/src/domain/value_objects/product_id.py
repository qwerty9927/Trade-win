"""Market product id value object in `BASE-QUOTE` form (e.g. `BTC-USD`)."""

from dataclasses import dataclass

from domain.constants.market import MAX_CODE_LEN
from domain.errors import ValidationError


@dataclass(frozen=True, slots=True, order=True)
class ProductId:
    """Normalized `BASE-QUOTE` market identifier."""

    value: str

    @classmethod
    def parse(cls, raw: str) -> "ProductId":
        """Trim and uppercase a product id, raising ValidationError if malformed."""
        trimmed = raw.strip()

        if trimmed.isascii():
            product_id = trimmed.upper()
            base, sep, quote = product_id.partition("-")

            if sep == "-" and is_code(base) and is_code(quote):
                return cls(product_id)
        raise ValidationError("product_id: must look like BASE-QUOTE, e.g. BTC-USD")

    @property
    def base(self) -> str:
        """Return the base currency code before `-`."""
        base, _, _ = self.value.partition("-")
        return base

    @property
    def quote(self) -> str:
        """Return the quote currency code after `-`."""
        _, _, quote = self.value.partition("-")
        return quote

    def __str__(self) -> str:
        return self.value


def is_code(code: str) -> bool:
    """Return whether `code` is 1-12 ASCII alphanumeric characters."""
    return 1 <= len(code) <= MAX_CODE_LEN and code.isascii() and code.isalnum()
