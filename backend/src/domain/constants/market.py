"""Market domain constants."""

from decimal import Decimal

MAX_CODE_LEN = 12
PERCENT_PRECISION = Decimal("0.01")
PERCENT_CALC_PRECISION = 50
# The most candles one chart page holds, matching one provider request.
CANDLES_PER_PAGE = 300
