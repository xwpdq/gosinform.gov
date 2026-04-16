from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


LawType = Literal["44-FZ", "223-FZ", "PP-615", "UNKNOWN"]
CurrencyCode = Literal["RUB", "USD", "EUR", "OTHER"]


class ProcurementLawsFilter(BaseModel):
    fz44: bool = True
    fz223: bool = True
    pp_rf_615: bool = True


class ProcurementSearchFilters(BaseModel):
    laws: ProcurementLawsFilter = Field(default_factory=ProcurementLawsFilter)
    price_from: float | None = Field(default=None, ge=0)
    price_to: float | None = Field(default=None, ge=0)
    currency_id: int = -1
    publish_date_from: str | None = None
    publish_date_to: str | None = None
    appl_submission_close_date_from: str | None = None
    appl_submission_close_date_to: str | None = None
    sort_by: str = "UPDATE_DATE"
    sort_direction_desc: bool = True
    search_filter: str = "Дата размещения"
    records_per_page: int = Field(default=10, ge=10, le=50)


class ProcurementSearchRequest(BaseModel):
    inn: str | None = None
    raw_query_url: str | None = None
    filters: ProcurementSearchFilters = Field(default_factory=ProcurementSearchFilters)
    fetch_all_pages: bool = True
    refresh_cache: bool = False


class ProcurementNormalizedQuery(BaseModel):
    search_string: str
    laws: ProcurementLawsFilter
    price_from: float | None = None
    price_to: float | None = None
    currency_id: int = -1
    publish_date_from: str | None = None
    publish_date_to: str | None = None
    appl_submission_close_date_from: str | None = None
    appl_submission_close_date_to: str | None = None
    sort_by: str = "UPDATE_DATE"
    sort_direction_desc: bool = True
    search_filter: str = "Дата размещения"
    records_per_page: int = 10
    page_number: int = 1


class ProcurementLot(BaseModel):
    lot_number: str | None = None
    title: str | None = None
    price: float | None = None
    currency: CurrencyCode = "OTHER"
    raw_fields: dict[str, str] = Field(default_factory=dict)


class ProcurementDocument(BaseModel):
    title: str
    url: str
    published_at: str | None = None


class ProcurementItem(BaseModel):
    notice_info_id: str
    law_type: LawType = "UNKNOWN"
    registry_number: str | None = None
    title: str | None = None
    customer_name: str | None = None
    customer_inn: str | None = None
    publish_date: str | None = None
    update_date: str | None = None
    start_price: float | None = None
    currency: CurrencyCode = "OTHER"
    status: str | None = None
    notice_url: str
    lots: list[ProcurementLot] = Field(default_factory=list)
    documents: list[ProcurementDocument] = Field(default_factory=list)
    raw_fields: dict[str, Any] = Field(default_factory=dict)


class ProcurementSearchResponse(BaseModel):
    search_key: str
    normalized_query: ProcurementNormalizedQuery
    total_found: int
    pages_scanned: int
    items: list[ProcurementItem] = Field(default_factory=list)
    is_partial: bool = False
    warnings: list[str] = Field(default_factory=list)
    from_cache: bool = False
    cached_at: datetime | None = None


class ProcurementHistoryEntry(BaseModel):
    search_key: str
    created_at: datetime
    search_string: str
    total_found: int
    pages_scanned: int
    status: Literal["ok", "partial", "empty", "error"]


class ProcurementHistoryResponse(BaseModel):
    entries: list[ProcurementHistoryEntry] = Field(default_factory=list)


class ProcurementExportFormat(BaseModel):
    format: Literal["csv", "json", "xlsx"]


class ProcurementExportFilters(BaseModel):
    law_type: str | None = None
    customer_name_contains: str | None = None
    status_contains: str | None = None
    min_price: float | None = Field(default=None, ge=0)
    max_price: float | None = Field(default=None, ge=0)
    title_contains: str | None = None
