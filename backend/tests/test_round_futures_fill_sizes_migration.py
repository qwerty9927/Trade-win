"""Unit tests for the pure planning step of migrations/0001_round_futures_fill_sizes.py."""

import importlib.util
from decimal import Decimal
from pathlib import Path
from types import ModuleType

from bson.decimal128 import Decimal128

MIGRATION_PATH = Path(__file__).parents[1] / "migrations" / "0001_round_futures_fill_sizes.py"


def _load_migration() -> ModuleType:
    spec = importlib.util.spec_from_file_location("round_futures_fill_sizes", MIGRATION_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


migration = _load_migration()


def test_truncated_size_floors_to_eight_decimals() -> None:
    assert migration.truncated_size(Decimal("0.016778523489932886")) == Decimal("0.01677852")
    assert migration.truncated_size(Decimal("0.019999999999")) == Decimal("0.01999999")


def test_truncated_size_keeps_short_sizes() -> None:
    assert migration.truncated_size(Decimal("2.5")) == Decimal("2.5")


def test_plan_changes_lists_only_sizes_with_extra_decimals() -> None:
    documents = [
        {"_id": "long", "size": Decimal128("0.016778523489932886")},
        {"_id": "short", "size": Decimal128("0.5")},
    ]

    changes, skipped = migration.plan_changes(documents)

    assert [(c.trade_id, c.new_size) for c in changes] == [("long", Decimal("0.01677852"))]
    assert skipped == []


def test_plan_changes_skips_sizes_that_would_become_zero() -> None:
    changes, skipped = migration.plan_changes([{"_id": "tiny", "size": Decimal128("0.000000001")}])

    assert changes == []
    assert skipped == ["tiny"]


def test_plan_changes_ignores_documents_without_a_decimal_size() -> None:
    changes, skipped = migration.plan_changes(
        [{"_id": "odd", "size": "1.123456789"}, {"_id": "none"}]
    )

    assert changes == []
    assert skipped == []
