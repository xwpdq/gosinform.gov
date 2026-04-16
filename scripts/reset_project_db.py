#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from config import settings

EMPTY_DB = {
    "search_history": [],
    "export_snapshots": {},
}


def write_empty_db(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = path.with_suffix(path.suffix + ".tmp")
    encoded = json.dumps(EMPTY_DB, ensure_ascii=False, indent=2) + "\n"
    temp_path.write_text(encoded, encoding="utf-8")
    temp_path.replace(path)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Reset procurement JSON mini-DB to empty state.",
    )
    parser.add_argument(
        "--path",
        type=Path,
        default=settings.CACHE_FILE_PATH,
        help="Path to mini-DB JSON file (default: CACHE_FILE_PATH).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    db_path = args.path.expanduser().resolve()
    write_empty_db(db_path)
    print(f"Mini-DB reset: {db_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
