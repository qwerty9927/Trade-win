"""Trade journal (fills and P&L) domain constants."""

from decimal import Decimal

MAX_TRADE_ID_LEN = 128
# P&L money figures (quote currency) are rounded half-even to this step on output.
PNL_MONEY_STEP = Decimal("0.00000001")
# Decimal digits used while matching lots; Decimal128 stores 34 significant digits.
PNL_PRECISION = 34
# Upper bound on fills loaded for one product's P&L, so the query stays bounded.
MAX_FILLS_PER_PRODUCT = 100_000
DEFAULT_FILL_PAGE_LIMIT = 50
