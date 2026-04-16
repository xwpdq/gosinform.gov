from __future__ import annotations

import csv
import io
import json
import re
from datetime import datetime, timezone
from typing import Any, AsyncIterator
from urllib.parse import parse_qs, urlparse

from openpyxl import Workbook

from core.schemas.procurements import (
    ProcurementExportFilters,
    ProcurementHistoryEntry,
    ProcurementHistoryResponse,
    ProcurementItem,
    ProcurementLawsFilter,
    ProcurementNormalizedQuery,
    ProcurementSearchRequest,
    ProcurementSearchResponse,
)
from core.services.procurements import build_search_key, filter_items_for_export
from infrastructure.gateway.zakupki import ZakupkiGateway
from infrastructure.storage.procurement_cache import ProcurementCache
from infrastructure.storage.procurement_meta_store import ProcurementMetaStore


class ProcurementService:
    def __init__(
        self,
        gateway: ZakupkiGateway,
        cache: ProcurementCache,
        meta_store: ProcurementMetaStore,
    ) -> None:
        self.gateway = gateway
        self.cache = cache
        self.meta_store = meta_store

    async def search(self, request: ProcurementSearchRequest) -> ProcurementSearchResponse:
        normalized_query = normalize_search_request(request)
        search_key = build_search_key(
            {
                "normalized_query": normalized_query.model_dump(mode="json"),
                "fetch_all_pages": request.fetch_all_pages,
            }
        )

        if not request.refresh_cache:
            cached = await self.cache.get_search(search_key)
            if cached is not None:
                payload, cached_at = cached
                response = ProcurementSearchResponse.model_validate(payload)
                response.from_cache = True
                response.cached_at = cached_at
                return response

        query_params = normalized_query_to_query_params(normalized_query)

        seeds, pages_scanned, total_found, page_warnings = await self.gateway.collect_notice_seeds(
            query_params,
            fetch_all_pages=request.fetch_all_pages,
        )

        items, item_warnings, is_partial = await self.gateway.fetch_notice_items(
            seeds=seeds,
            cache=self.cache,
            refresh_cache=request.refresh_cache,
        )

        warnings = page_warnings + item_warnings

        response = ProcurementSearchResponse(
            search_key=search_key,
            normalized_query=normalized_query,
            total_found=total_found,
            pages_scanned=pages_scanned,
            items=items,
            is_partial=is_partial or bool(page_warnings),
            warnings=warnings,
            from_cache=False,
        )

        serialized_response = response.model_dump(mode="json")
        cached_at = await self.cache.set_search(search_key, serialized_response)
        response.cached_at = cached_at

        await self.meta_store.set_export_snapshot(search_key, serialized_response)
        await self.meta_store.append_history(_build_history_entry(response).model_dump(mode="json"))
        return response

    async def search_stream(self, request: ProcurementSearchRequest) -> AsyncIterator[dict[str, Any]]:
        normalized_query = normalize_search_request(request)
        search_key = build_search_key(
            {
                "normalized_query": normalized_query.model_dump(mode="json"),
                "fetch_all_pages": request.fetch_all_pages,
            }
        )

        if not request.refresh_cache:
            cached = await self.cache.get_search(search_key)
            if cached is not None:
                payload, cached_at = cached
                response = ProcurementSearchResponse.model_validate(payload)
                response.from_cache = True
                response.cached_at = cached_at

                yield {
                    "type": "meta",
                    "search_key": response.search_key,
                    "normalized_query": response.normalized_query.model_dump(mode="json"),
                    "total_found": response.total_found,
                    "pages_scanned": response.pages_scanned,
                    "total_items": len(response.items),
                    "warnings": response.warnings,
                    "from_cache": True,
                    "cached_at": cached_at.isoformat(),
                }

                for index, item in enumerate(response.items, start=1):
                    yield {
                        "type": "item",
                        "search_key": response.search_key,
                        "index": index,
                        "total_items": len(response.items),
                        "item": item.model_dump(mode="json"),
                    }

                yield {
                    "type": "complete",
                    "search_key": response.search_key,
                    "total_found": response.total_found,
                    "pages_scanned": response.pages_scanned,
                    "items_count": len(response.items),
                    "is_partial": response.is_partial,
                    "warnings": response.warnings,
                    "from_cache": True,
                    "cached_at": cached_at.isoformat(),
                }
                return

        query_params = normalized_query_to_query_params(normalized_query)
        page_number = max(1, normalized_query.page_number)
        first_page_seeds, max_page, total_found = await self.gateway.collect_notice_seeds_page(
            query_params,
            page_number=page_number,
        )

        pages_scanned = 1
        page_warnings: list[str] = []
        item_warnings: list[str] = []
        items: list[ProcurementItem] = []

        is_partial = False
        seen_seed_keys: set[str] = set()

        expected_total_items = total_found if total_found > 0 else len(first_page_seeds)

        yield {
            "type": "meta",
            "search_key": search_key,
            "normalized_query": normalized_query.model_dump(mode="json"),
            "total_found": total_found,
            "pages_scanned": pages_scanned,
            "total_items": expected_total_items,
            "warnings": [],
            "from_cache": False,
            "cached_at": None,
        }

        async def stream_page_seeds(page_seeds: list[Any]) -> AsyncIterator[dict[str, Any]]:
            deduped: list[Any] = []
            for seed in page_seeds:
                if seed.cache_key in seen_seed_keys:
                    continue
                seen_seed_keys.add(seed.cache_key)
                deduped.append(seed)

            if not deduped:
                return

            async for seed, item, error in self.gateway.fetch_notice_items_stream(
                seeds=deduped,
                cache=self.cache,
                refresh_cache=request.refresh_cache,
            ):
                if error:
                    warning = f"Закупка {seed.notice_info_id}: {error}"
                    item_warnings.append(warning)
                    nonlocal_is_partial[0] = True
                    yield {
                        "type": "warning",
                        "search_key": search_key,
                        "detail": warning,
                    }
                    continue

                if item is None:
                    continue

                items.append(item)
                yield {
                    "type": "item",
                    "search_key": search_key,
                    "index": len(items),
                    "total_items": expected_total_items,
                    "item": item.model_dump(mode="json"),
                }

        nonlocal_is_partial = [False]
        async for event in stream_page_seeds(first_page_seeds):
            yield event

        if request.fetch_all_pages and max_page > page_number:
            for page in range(page_number + 1, max_page + 1):
                try:
                    page_seeds, _, _ = await self.gateway.collect_notice_seeds_page(
                        query_params,
                        page_number=page,
                    )
                    pages_scanned += 1

                    async for event in stream_page_seeds(page_seeds):
                        yield event
                except Exception as exc:
                    nonlocal_is_partial[0] = True
                    warning = f"Страница {page}: {exc}"
                    page_warnings.append(warning)
                    yield {
                        "type": "warning",
                        "search_key": search_key,
                        "detail": warning,
                    }

        is_partial = nonlocal_is_partial[0]
        warnings = page_warnings + item_warnings

        response = ProcurementSearchResponse(
            search_key=search_key,
            normalized_query=normalized_query,
            total_found=total_found,
            pages_scanned=pages_scanned,
            items=items,
            is_partial=is_partial or bool(page_warnings),
            warnings=warnings,
            from_cache=False,
        )

        serialized_response = response.model_dump(mode="json")
        cached_at = await self.cache.set_search(search_key, serialized_response)
        response.cached_at = cached_at

        await self.meta_store.set_export_snapshot(search_key, serialized_response)
        await self.meta_store.append_history(_build_history_entry(response).model_dump(mode="json"))

        yield {
            "type": "complete",
            "search_key": search_key,
            "total_found": response.total_found,
            "pages_scanned": response.pages_scanned,
            "items_count": len(response.items),
            "is_partial": response.is_partial,
            "warnings": response.warnings,
            "from_cache": False,
            "cached_at": cached_at.isoformat(),
        }

    async def get_history(self, limit: int = 20) -> ProcurementHistoryResponse:
        raw_entries = await self.meta_store.get_history(limit=limit)
        entries: list[ProcurementHistoryEntry] = []

        for raw in raw_entries:
            try:
                entries.append(ProcurementHistoryEntry.model_validate(raw))
            except Exception:
                continue

        return ProcurementHistoryResponse(entries=entries)

    async def export(
        self,
        search_key: str,
        fmt: str,
        filters: ProcurementExportFilters,
    ) -> tuple[bytes, str, str]:
        cached = await self.cache.get_search(search_key)
        if cached is None:
            cached = await self.meta_store.get_export_snapshot(search_key)
        if cached is None:
            raise KeyError(search_key)

        payload, _ = cached
        response = ProcurementSearchResponse.model_validate(payload)
        filtered_items = filter_items_for_export(response.items, filters)

        rows = [_item_to_row(item) for item in filtered_items]
        fmt_value = fmt.lower()

        if fmt_value == "json":
            content = json.dumps(rows, ensure_ascii=False, indent=2).encode("utf-8")
            return content, "application/json; charset=utf-8", f"{search_key}.json"

        if fmt_value == "csv":
            stream = io.StringIO()
            writer = csv.DictWriter(stream, fieldnames=_EXPORT_HEADERS)
            writer.writeheader()
            writer.writerows(rows)
            return stream.getvalue().encode("utf-8-sig"), "text/csv; charset=utf-8", f"{search_key}.csv"

        if fmt_value == "xlsx":
            wb = Workbook()
            ws = wb.active
            ws.title = "procurements"
            ws.append(_EXPORT_HEADERS)
            for row in rows:
                ws.append([row.get(header, "") for header in _EXPORT_HEADERS])

            binary = io.BytesIO()
            wb.save(binary)
            return (
                binary.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                f"{search_key}.xlsx",
            )

        raise ValueError(f"Unsupported format: {fmt}")


def normalize_search_request(request: ProcurementSearchRequest) -> ProcurementNormalizedQuery:
    raw_url_params = _extract_url_params(request.raw_query_url)

    request_includes_filters = "filters" in request.model_fields_set

    if request_includes_filters:
        laws = ProcurementLawsFilter(
            fz44=request.filters.laws.fz44,
            fz223=request.filters.laws.fz223,
            pp_rf_615=request.filters.laws.pp_rf_615,
        )
        price_from = request.filters.price_from
        price_to = request.filters.price_to
        currency_id = request.filters.currency_id
        publish_date_from = request.filters.publish_date_from
        publish_date_to = request.filters.publish_date_to
        appl_submission_close_date_from = request.filters.appl_submission_close_date_from
        appl_submission_close_date_to = request.filters.appl_submission_close_date_to
        sort_by = request.filters.sort_by
        sort_direction_desc = request.filters.sort_direction_desc
        search_filter = request.filters.search_filter
        records_per_page = request.filters.records_per_page
    else:
        laws = ProcurementLawsFilter(
            fz44=_is_on(raw_url_params.get("fz44"), default=True),
            fz223=_is_on(raw_url_params.get("fz223"), default=True),
            pp_rf_615=_is_on(raw_url_params.get("ppRf615"), default=True),
        )
        price_from = _safe_float(raw_url_params.get("priceFromGeneral"))
        price_to = _safe_float(raw_url_params.get("priceToGeneral"))
        currency_id = _safe_int(raw_url_params.get("currencyIdGeneral"), default=-1)
        publish_date_from = raw_url_params.get("publishDateFrom")
        publish_date_to = raw_url_params.get("publishDateTo")
        appl_submission_close_date_from = raw_url_params.get("applSubmissionCloseDateFrom")
        appl_submission_close_date_to = raw_url_params.get("applSubmissionCloseDateTo")
        sort_by = raw_url_params.get("sortBy") or "UPDATE_DATE"
        sort_direction_desc = (raw_url_params.get("sortDirection") or "false").lower() != "true"
        search_filter = raw_url_params.get("search-filter") or "Дата размещения"
        records_per_page = _safe_records_per_page(raw_url_params.get("recordsPerPage"), default=10)

    search_string = (request.inn or raw_url_params.get("searchString") or "").strip()
    if not search_string:
        raise ValueError("ИНН или searchString обязателен")

    page_number = _safe_int(raw_url_params.get("pageNumber"), default=1)

    publish_date_from = _normalize_date(publish_date_from)
    publish_date_to = _normalize_date(publish_date_to)
    appl_submission_close_date_from = _normalize_date(appl_submission_close_date_from)
    appl_submission_close_date_to = _normalize_date(appl_submission_close_date_to)

    if price_from is not None and price_to is not None and price_from > price_to:
        price_from, price_to = price_to, price_from

    return ProcurementNormalizedQuery(
        search_string=search_string,
        laws=laws,
        price_from=price_from,
        price_to=price_to,
        currency_id=currency_id,
        publish_date_from=publish_date_from,
        publish_date_to=publish_date_to,
        appl_submission_close_date_from=appl_submission_close_date_from,
        appl_submission_close_date_to=appl_submission_close_date_to,
        sort_by=sort_by or "UPDATE_DATE",
        sort_direction_desc=sort_direction_desc,
        search_filter=search_filter or "Дата размещения",
        records_per_page=max(10, min(50, records_per_page)),
        page_number=max(1, page_number),
    )


def normalized_query_to_query_params(query: ProcurementNormalizedQuery) -> dict[str, str]:
    payload: dict[str, str] = {
        "searchString": query.search_string,
        "morphology": "on",
        "search-filter": query.search_filter,
        "pageNumber": str(query.page_number),
        "sortDirection": "false" if query.sort_direction_desc else "true",
        "recordsPerPage": f"_{query.records_per_page}",
        "showLotsInfoHidden": "false",
        "sortBy": query.sort_by,
        "af": "on",
        "ca": "on",
        "pc": "on",
        "pa": "on",
        "currencyIdGeneral": str(query.currency_id),
    }

    if query.laws.fz44:
        payload["fz44"] = "on"
    if query.laws.fz223:
        payload["fz223"] = "on"
    if query.laws.pp_rf_615:
        payload["ppRf615"] = "on"

    if query.price_from is not None:
        payload["priceFromGeneral"] = _float_to_str(query.price_from)
    if query.price_to is not None:
        payload["priceToGeneral"] = _float_to_str(query.price_to)

    if query.publish_date_from:
        payload["publishDateFrom"] = query.publish_date_from
    if query.publish_date_to:
        payload["publishDateTo"] = query.publish_date_to
    if query.appl_submission_close_date_from:
        payload["applSubmissionCloseDateFrom"] = query.appl_submission_close_date_from
    if query.appl_submission_close_date_to:
        payload["applSubmissionCloseDateTo"] = query.appl_submission_close_date_to

    return payload


def _build_history_entry(response: ProcurementSearchResponse) -> ProcurementHistoryEntry:
    status = "ok"
    if response.total_found == 0:
        status = "empty"
    elif response.is_partial:
        status = "partial"
    elif not response.items and response.warnings:
        status = "error"

    return ProcurementHistoryEntry(
        search_key=response.search_key,
        created_at=response.cached_at or datetime.now(timezone.utc),
        search_string=response.normalized_query.search_string,
        total_found=response.total_found,
        pages_scanned=response.pages_scanned,
        status=status,
    )


def _extract_url_params(raw_query_url: str | None) -> dict[str, str]:
    if not raw_query_url:
        return {}

    parsed = urlparse(raw_query_url)
    query = parse_qs(parsed.query, keep_blank_values=True)
    return {
        key: values[-1].strip()
        for key, values in query.items()
        if values and values[-1].strip() != ""
    }


def _safe_int(value: str | None, default: int) -> int:
    if value is None:
        return default

    cleaned = re.sub(r"[^0-9-]", "", value)
    if cleaned == "":
        return default

    try:
        return int(cleaned)
    except ValueError:
        return default


def _safe_float(value: str | None) -> float | None:
    if value is None or value.strip() == "":
        return None

    cleaned = value.replace(" ", "").replace(",", ".")
    cleaned = re.sub(r"[^0-9.]", "", cleaned)
    if cleaned == "" or cleaned == ".":
        return None

    try:
        return float(cleaned)
    except ValueError:
        return None


def _safe_records_per_page(value: str | None, default: int) -> int:
    if value is None or value.strip() == "":
        return default

    cleaned = value.strip().lstrip("_")
    parsed = _safe_int(cleaned, default=default)
    return max(10, min(50, parsed))


def _is_on(value: str | None, default: bool) -> bool:
    if value is None:
        return default
    return value.lower() in {"1", "true", "yes", "on"}


def _normalize_date(value: str | None) -> str | None:
    if value is None or value.strip() == "":
        return None

    cleaned = value.strip()
    if not re.fullmatch(r"\d{2}\.\d{2}\.\d{4}", cleaned):
        return None
    return cleaned


def _float_to_str(value: float) -> str:
    if float(value).is_integer():
        return str(int(value))
    return str(round(value, 2))


_EXPORT_HEADERS = [
    "notice_info_id",
    "law_type",
    "registry_number",
    "title",
    "customer_name",
    "customer_inn",
    "publish_date",
    "update_date",
    "start_price",
    "currency",
    "status",
    "notice_url",
    "lots_count",
    "documents_count",
]


def _item_to_row(item: ProcurementItem) -> dict[str, Any]:
    return {
        "notice_info_id": item.notice_info_id,
        "law_type": item.law_type,
        "registry_number": item.registry_number or "",
        "title": item.title or "",
        "customer_name": item.customer_name or "",
        "customer_inn": item.customer_inn or "",
        "publish_date": item.publish_date or "",
        "update_date": item.update_date or "",
        "start_price": item.start_price if item.start_price is not None else "",
        "currency": item.currency,
        "status": item.status or "",
        "notice_url": item.notice_url,
        "lots_count": len(item.lots),
        "documents_count": len(item.documents),
    }
