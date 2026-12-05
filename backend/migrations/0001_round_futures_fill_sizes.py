"""Truncate stored futures fill sizes to 8 decimals, the precision the record form now saves.

Dry run by default: lists each change and writes nothing.

    uv run python migrations/0001_round_futures_fill_sizes.py            # dry run
    uv run python migrations/0001_round_futures_fill_sizes.py --apply    # back up, then update
    uv run python migrations/0001_round_futures_fill_sizes.py --rollback # restore backed-up sizes

Before updating, each original size is copied to `futures_fills_size_backup_0001`, so
`--rollback` can put it back. Sizes that would truncate to zero are left alone and reported.
"""

import argparse
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import ROUND_DOWN, Decimal

from bson.decimal128 import Decimal128
from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.collection import Collection

SIZE_DECIMALS = 8
SIZE_STEP = Decimal(1).scaleb(-SIZE_DECIMALS)
FILLS = "futures_fills"
BACKUP = "futures_fills_size_backup_0001"

Document = dict[str, object]


@dataclass(frozen=True)
class SizeChange:
    trade_id: str
    old_size: Decimal
    new_size: Decimal


def truncated_size(size: Decimal) -> Decimal:
    """Floor a size to `SIZE_DECIMALS` decimals, matching the frontend's margin sizing."""
    return size.quantize(SIZE_STEP, rounding=ROUND_DOWN).normalize()


def plan_changes(documents: list[Document]) -> tuple[list[SizeChange], list[str]]:
    """Return the sizes to change and the trade ids skipped because they would become zero."""
    changes: list[SizeChange] = []
    skipped: list[str] = []

    for document in documents:
        size = document.get("size")
        if not isinstance(size, Decimal128):
            continue

        old_size = size.to_decimal()
        new_size = truncated_size(old_size)
        if new_size == old_size:
            continue

        if new_size == 0:
            skipped.append(str(document["_id"]))
            continue

        changes.append(SizeChange(str(document["_id"]), old_size, new_size))
    return changes, skipped


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Truncate stored futures fill sizes to 8 decimals."
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="back up and update the sizes")
    mode.add_argument("--rollback", action="store_true", help="restore sizes from the backup")
    args = parser.parse_args()

    load_dotenv()
    from config.settings import Settings

    settings = Settings.from_env()
    client: MongoClient[Document] = MongoClient(
        settings.mongodb_url,
        tz_aware=True,
        serverSelectionTimeoutMS=settings.mongodb_server_selection_timeout_ms,
    )

    try:
        database = client.get_database(settings.mongodb_db_name)
        fills = database.get_collection(FILLS)
        backup = database.get_collection(BACKUP)

        if args.rollback:
            return _rollback(fills, backup)

        return _round(fills, backup, apply=args.apply)
    finally:
        client.close()


def _round(fills: Collection[Document], backup: Collection[Document], *, apply: bool) -> int:
    documents = list(fills.find({}, {"size": 1}))
    changes, skipped = plan_changes(documents)

    for change in changes:
        print(f"{change.trade_id}: {change.old_size} -> {change.new_size}")
    for trade_id in skipped:
        print(f"{trade_id}: skipped, size would truncate to 0")
    print(f"{len(changes)} of {len(documents)} futures fills to change, {len(skipped)} skipped")

    if not apply or not changes:
        if changes:
            print("Dry run: nothing written. Re-run with --apply to update.")
        return 0

    migrated_at = datetime.now(UTC)
    for change in changes:
        backup.update_one(
            {"_id": change.trade_id},
            {"$setOnInsert": {"size": Decimal128(change.old_size), "migrated_at": migrated_at}},
            upsert=True,
        )
        fills.update_one({"_id": change.trade_id}, {"$set": {"size": Decimal128(change.new_size)}})
    print(f"Updated {len(changes)} sizes; originals kept in {BACKUP}.")
    return 0


def _rollback(fills: Collection[Document], backup: Collection[Document]) -> int:
    restored = 0

    for saved in backup.find({}):
        result = fills.update_one({"_id": saved["_id"]}, {"$set": {"size": saved["size"]}})
        restored += result.modified_count
    print(f"Restored {restored} sizes from {BACKUP}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
