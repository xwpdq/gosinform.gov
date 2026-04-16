from __future__ import annotations

import hashlib
import json
from typing import Any

from core.schemas.procurements import ProcurementExportFilters, ProcurementItem


def build_search_key(payload: dict[str, Any]) -> str:
    packed = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    digest = hashlib.sha1(packed.encode("utf-8")).hexdigest()[:16]
    return f"search-{digest}"


def filter_items_for_export(
    items: list[ProcurementItem],
    filters: ProcurementExportFilters,
) -> list[ProcurementItem]:
    result: list[ProcurementItem] = []

    for item in items:
        if filters.law_type and item.law_type != filters.law_type:
            continue

        if filters.customer_name_contains and (
            not item.customer_name
            or filters.customer_name_contains.lower() not in item.customer_name.lower()
        ):
            continue

        if filters.status_contains and (
            not item.status
            or filters.status_contains.lower() not in item.status.lower()
        ):
            continue

        if filters.title_contains and (
            not item.title
            or filters.title_contains.lower() not in item.title.lower()
        ):
            continue

        if filters.min_price is not None:
            if item.start_price is None or item.start_price < filters.min_price:
                continue

        if filters.max_price is not None:
            if item.start_price is None or item.start_price > filters.max_price:
                continue

        result.append(item)

    return result
