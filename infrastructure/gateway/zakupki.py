from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, AsyncIterator
from urllib.parse import urlencode, urljoin

import aiohttp
from aiohttp import ClientSession
from aiohttp_socks import ProxyConnector
from bs4 import BeautifulSoup, Tag

from core.schemas.procurements import CurrencyCode, ProcurementDocument, ProcurementItem, ProcurementLot
from infrastructure.storage.procurement_cache import ProcurementCache


@dataclass(frozen=True)
class NoticeSeed:
    cache_key: str
    notice_info_id: str
    law_type: str
    notice_url: str


class ZakupkiGateway:
    def __init__(
        self,
        base_url: str,
        search_path: str,
        timeout_sec: int = 25,
        retries: int = 3,
        user_agent: str = "goszakupki-explorer/1.0",
        proxy_url: str | None = None,
        allow_insecure_ssl: bool = True,
        max_notice_concurrency: int = 6,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.search_path = search_path
        self.timeout_sec = max(timeout_sec, 5)
        self.retries = max(retries, 1)
        self.user_agent = user_agent
        self.proxy_url = proxy_url
        self.allow_insecure_ssl = allow_insecure_ssl
        self.max_notice_concurrency = max(max_notice_concurrency, 1)

        self._session: ClientSession | None = None

    async def start(self) -> None:
        if self._session is not None and not self._session.closed:
            return

        timeout = aiohttp.ClientTimeout(total=float(self.timeout_sec))

        connector = None
        if self.proxy_url and self.proxy_url.startswith("socks"):
            connector = ProxyConnector.from_url(self.proxy_url)

        self._session = aiohttp.ClientSession(
            timeout=timeout,
            raise_for_status=True,
            connector=connector,
            headers={"User-Agent": self.user_agent},
        )

    async def close(self) -> None:
        if self._session and not self._session.closed:
            await self._session.close()
        self._session = None

    async def collect_notice_seeds(
        self,
        query_params: dict[str, str],
        fetch_all_pages: bool,
    ) -> tuple[list[NoticeSeed], int, int, list[str]]:
        warnings: list[str] = []

        page_number = max(1, _safe_int(query_params.get("pageNumber"), default=1))

        first_html = await self._request_text(self._build_search_url(query_params, page_number))
        first_seeds, max_page, total_found = self._parse_search_page(first_html)

        all_seeds = list(first_seeds)
        pages_scanned = 1

        if fetch_all_pages:
            for page in range(page_number + 1, max_page + 1):
                try:
                    page_html = await self._request_text(
                        self._build_search_url(query_params, page),
                    )
                    page_seeds, _, _ = self._parse_search_page(page_html)
                    all_seeds.extend(page_seeds)
                    pages_scanned += 1
                except Exception as exc:
                    warnings.append(f"Страница {page}: {exc}")

        dedup: dict[str, NoticeSeed] = {}
        for seed in all_seeds:
            dedup[seed.cache_key] = seed

        return list(dedup.values()), pages_scanned, total_found, warnings

    async def collect_notice_seeds_page(
        self,
        query_params: dict[str, str],
        page_number: int,
    ) -> tuple[list[NoticeSeed], int, int]:
        html_document = await self._request_text(self._build_search_url(query_params, max(1, page_number)))
        return self._parse_search_page(html_document)

    async def fetch_notice_items(
        self,
        seeds: list[NoticeSeed],
        cache: ProcurementCache,
        refresh_cache: bool,
    ) -> tuple[list[ProcurementItem], list[str], bool]:
        warnings: list[str] = []
        is_partial = False

        semaphore = asyncio.Semaphore(self.max_notice_concurrency)

        async def worker(seed: NoticeSeed) -> ProcurementItem | None:
            nonlocal is_partial
            try:
                async with semaphore:
                    return await self._fetch_single_notice(
                        seed=seed,
                        cache=cache,
                        refresh_cache=refresh_cache,
                    )
            except Exception as exc:
                is_partial = True
                warnings.append(f"Закупка {seed.notice_info_id}: {exc}")
                return None

        results = await asyncio.gather(*(worker(seed) for seed in seeds))

        items = [item for item in results if item is not None]
        return items, warnings, is_partial

    async def fetch_notice_items_stream(
        self,
        seeds: list[NoticeSeed],
        cache: ProcurementCache,
        refresh_cache: bool,
    ) -> AsyncIterator[tuple[NoticeSeed, ProcurementItem | None, str | None]]:
        semaphore = asyncio.Semaphore(self.max_notice_concurrency)

        async def worker(seed: NoticeSeed) -> tuple[NoticeSeed, ProcurementItem | None, str | None]:
            try:
                async with semaphore:
                    item = await self._fetch_single_notice(
                        seed=seed,
                        cache=cache,
                        refresh_cache=refresh_cache,
                    )
                return seed, item, None
            except Exception as exc:
                return seed, None, str(exc)

        tasks = [asyncio.create_task(worker(seed)) for seed in seeds]

        try:
            for task in asyncio.as_completed(tasks):
                yield await task
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            if tasks:
                await asyncio.gather(*tasks, return_exceptions=True)

    async def _fetch_single_notice(
        self,
        seed: NoticeSeed,
        cache: ProcurementCache,
        refresh_cache: bool,
    ) -> ProcurementItem:
        if not refresh_cache:
            cached_notice = await cache.get_notice(seed.notice_info_id)
            if cached_notice is not None:
                payload, _ = cached_notice
                return ProcurementItem.model_validate(payload)

        common_html = await self._request_text(seed.notice_url)
        common_soup = BeautifulSoup(common_html, "html.parser")

        common_fields = _extract_title_value_pairs(common_soup)
        inline_pairs = _extract_inline_pairs(common_soup)
        common_fields.update(inline_pairs)

        top_price = _extract_top_price(common_soup)
        if top_price:
            common_fields.setdefault("Начальная цена", top_price)

        details: dict[str, Any] = {
            "notice_info_id": seed.notice_info_id,
            "law_type": seed.law_type,
            "notice_url": seed.notice_url,
            "registry_number": _pick_field(
                common_fields,
                ["Реестровый номер извещения", "Реестровый номер"],
            ),
            "title": _pick_field(common_fields, ["Наименование закупки", "Объект закупки"]),
            "customer_name": _pick_field(
                common_fields,
                ["Наименование организации", "Заказчик"],
            ),
            "customer_inn": _pick_field(common_fields, ["ИНН"]),
            "publish_date": _pick_field(
                common_fields,
                ["Дата размещения извещения", "Размещено"],
            ),
            "update_date": _pick_field(
                common_fields,
                ["Дата размещения текущей редакции извещения", "Обновлено"],
            ),
            "status": _pick_field(common_fields, ["Этап закупки", "Статус"]),
            "raw_fields": common_fields,
        }

        if details["registry_number"] is None and seed.cache_key.startswith("reg:"):
            details["registry_number"] = seed.notice_info_id

        start_price_text = _pick_field(
            common_fields,
            ["Начальная цена", "Начальная (максимальная) цена договора"],
        )
        start_price_value, currency = _parse_money_and_currency(start_price_text)
        details["start_price"] = start_price_value
        details["currency"] = currency

        lots: list[ProcurementLot] = []
        docs: list[ProcurementDocument] = []

        try:
            lots = await self._fetch_lots(seed.notice_url)
        except Exception:
            lots = []

        try:
            docs = await self._fetch_documents(seed.notice_url)
        except Exception:
            docs = []

        details["lots"] = [lot.model_dump() for lot in lots]
        details["documents"] = [doc.model_dump() for doc in docs]

        item = ProcurementItem.model_validate(details)
        await cache.set_notice(seed.notice_info_id, item.model_dump(mode="json"))
        return item

    async def _fetch_lots(self, common_url: str) -> list[ProcurementLot]:
        lot_url = common_url.replace("/common-info.html", "/lot-list.html")
        html = await self._request_text(lot_url)
        soup = BeautifulSoup(html, "html.parser")

        lots: list[ProcurementLot] = []

        entry_blocks = soup.select(".search-registry-entry-block")
        if not entry_blocks:
            pairs = _extract_title_value_pairs(soup)
            if pairs:
                lot_price_text = _pick_field(
                    pairs,
                    ["Начальная цена", "Начальная (максимальная) цена договора"],
                )
                lot_price, lot_currency = _parse_money_and_currency(lot_price_text)
                lots.append(
                    ProcurementLot(
                        lot_number=None,
                        title=_pick_field(
                            pairs,
                            [
                                "Наименование объекта закупки",
                                "Наименование предмета договора",
                                "Объект закупки",
                            ],
                        ),
                        price=lot_price,
                        currency=lot_currency,
                        raw_fields=pairs,
                    )
                )
            return lots

        for block in entry_blocks:
            pairs = _extract_title_value_pairs(block)
            if not pairs:
                continue

            block_text = _clean_text(block.get_text(" ", strip=True))
            lot_match = re.search(r"Лот\s*№\s*([0-9]+)", block_text, flags=re.IGNORECASE)
            lot_number = lot_match.group(1) if lot_match else None

            lot_price_text = _pick_field(
                pairs,
                ["Начальная цена", "Начальная (максимальная) цена договора"],
            )
            lot_price, lot_currency = _parse_money_and_currency(lot_price_text)

            lots.append(
                ProcurementLot(
                    lot_number=lot_number,
                    title=_pick_field(
                        pairs,
                        [
                            "Наименование объекта закупки",
                            "Наименование предмета договора",
                            "Объект закупки",
                        ],
                    ),
                    price=lot_price,
                    currency=lot_currency,
                    raw_fields=pairs,
                )
            )

        return lots

    async def _fetch_documents(self, common_url: str) -> list[ProcurementDocument]:
        docs_url = common_url.replace("/common-info.html", "/documents.html")
        html = await self._request_text(docs_url)
        soup = BeautifulSoup(html, "html.parser")

        out: list[ProcurementDocument] = []
        seen: set[str] = set()

        for anchor in soup.select("a[href]"):
            href = (anchor.get("href") or "").strip()
            if not href or href.startswith("javascript:"):
                continue

            if any(
                marker in href
                for marker in (
                    "/common-info.html",
                    "/lot-list.html",
                    "/contract-info.html",
                    "/changes-and-explanations.html",
                    "/protocols.html",
                    "/event-journal.html",
                )
            ):
                continue

            full_url = urljoin(self.base_url, href)
            title = _clean_text(anchor.get_text(" ", strip=True))
            if not title:
                continue

            is_document_link = any(
                key in full_url.lower()
                for key in (
                    "download",
                    "/document/",
                    ".pdf",
                    ".doc",
                    ".docx",
                    ".xls",
                    ".xlsx",
                    ".zip",
                    "attachment",
                )
            )
            if not is_document_link:
                continue

            if full_url in seen:
                continue
            seen.add(full_url)

            parent_text = _clean_text(anchor.parent.get_text(" ", strip=True) if anchor.parent else "")
            published_at = _extract_date(parent_text)

            out.append(
                ProcurementDocument(
                    title=title,
                    url=full_url,
                    published_at=published_at,
                )
            )

        return out

    async def _request_text(self, url: str) -> str:
        if self._session is None or self._session.closed:
            await self.start()

        if self._session is None:
            raise RuntimeError("HTTP session is not initialized")

        last_error: Exception | None = None

        for attempt in range(1, self.retries + 1):
            try:
                request_kwargs: dict[str, Any] = {}
                if self.proxy_url and not self.proxy_url.startswith("socks"):
                    request_kwargs["proxy"] = self.proxy_url
                if self.allow_insecure_ssl:
                    request_kwargs["ssl"] = False

                async with self._session.get(url, **request_kwargs) as response:
                    return await response.text(encoding="utf-8", errors="replace")
            except (aiohttp.ClientError, asyncio.TimeoutError) as exc:
                last_error = exc
                if attempt < self.retries:
                    await asyncio.sleep(min(0.3 * attempt, 1.2))

        if last_error is not None:
            raise RuntimeError(str(last_error)) from last_error

        raise RuntimeError("Request failed without details")

    def _parse_search_page(self, html_document: str) -> tuple[list[NoticeSeed], int, int]:
        soup = BeautifulSoup(html_document, "html.parser")

        seeds: list[NoticeSeed] = []
        for anchor in soup.select('a[href*="/epz/order/notice/"][href*="common-info.html?"]'):
            href = anchor.get("href") or ""
            notice_match = re.search(r"noticeInfoId=(\d+)", href)
            reg_match = re.search(r"regNumber=([0-9]+)", href)
            if notice_match is None and reg_match is None:
                continue

            if notice_match is not None:
                identifier = notice_match.group(1)
                cache_key = f"notice:{identifier}"
            else:
                identifier = reg_match.group(1)
                cache_key = f"reg:{identifier}"

            law_type = _law_type_from_href(href)
            full_url = urljoin(self.base_url, href)
            seeds.append(
                NoticeSeed(
                    cache_key=cache_key,
                    notice_info_id=identifier,
                    law_type=law_type,
                    notice_url=full_url,
                )
            )

        max_page = 1
        for element in soup.select("[data-pagenumber]"):
            raw = element.attrs.get("data-pagenumber")
            page = _safe_int(raw)
            if page is not None:
                max_page = max(max_page, page)

        total_found = 0
        total_block = soup.select_one(".search-results__total")
        if total_block is not None:
            total_text = _clean_text(total_block.get_text(" ", strip=True))
            total_found = _extract_int(total_text) or 0

        if total_found == 0:
            total_found = len(seeds)

        return seeds, max_page, total_found

    def _build_search_url(self, query_params: dict[str, str], page_number: int) -> str:
        payload = dict(query_params)
        payload["pageNumber"] = str(page_number)
        encoded = urlencode(payload, doseq=False)
        return f"{self.base_url}{self.search_path}?{encoded}"


_TITLE_CLASS_TO_VALUE_CLASS: dict[str, str] = {
    "common-text__title": "common-text__value",
    "registry-entry__body-title": "registry-entry__body-value",
    "data-block__title": "data-block__value",
    "price-block__title": "price-block__value",
    "cardMainInfo__title": "cardMainInfo__content",
    "section__title": "section__info",
}


def _extract_title_value_pairs(container: BeautifulSoup | Tag) -> dict[str, str]:
    pairs: dict[str, str] = {}

    selector = ", ".join(f".{name}" for name in _TITLE_CLASS_TO_VALUE_CLASS)
    for title_el in container.select(selector):
        title_class = next(
            (
                name
                for name in _TITLE_CLASS_TO_VALUE_CLASS
                if name in (title_el.get("class") or [])
            ),
            None,
        )
        if title_class is None:
            continue

        value_class = _TITLE_CLASS_TO_VALUE_CLASS[title_class]
        title = _clean_text(title_el.get_text(" ", strip=True))
        if not title:
            continue

        value = ""
        sibling = title_el.find_next_sibling()
        scan_count = 0
        while sibling is not None and scan_count < 5:
            classes = sibling.get("class") or []
            if value_class in classes:
                value = _clean_text(sibling.get_text(" ", strip=True))
                break
            sibling = sibling.find_next_sibling()
            scan_count += 1

        if not value:
            parent = title_el.parent
            if parent is not None:
                nested = parent.select_one(f".{value_class}")
                if nested is not None:
                    value = _clean_text(nested.get_text(" ", strip=True))

        if value:
            pairs[title] = value

    return pairs


def _extract_inline_pairs(container: BeautifulSoup | Tag) -> dict[str, str]:
    pairs: dict[str, str] = {}
    for gray in container.select(".common-text__value--gray"):
        key = _clean_text(gray.get_text(" ", strip=True))
        if not key:
            continue
        value_el = gray.find_next_sibling(class_="common-text__value")
        if value_el is None:
            continue
        value = _clean_text(value_el.get_text(" ", strip=True))
        if value:
            pairs[key] = value
    return pairs


def _extract_top_price(container: BeautifulSoup | Tag) -> str | None:
    title = container.select_one(".price-block__title")
    value = container.select_one(".price-block__value")
    if title is None or value is None:
        return None
    title_text = _clean_text(title.get_text(" ", strip=True)).lower()
    if "цена" not in title_text:
        return None
    return _clean_text(value.get_text(" ", strip=True))


def _pick_field(fields: dict[str, str], candidates: list[str]) -> str | None:
    lowered_map = {key.lower(): value for key, value in fields.items()}

    for candidate in candidates:
        key = candidate.lower()
        if key in lowered_map:
            return lowered_map[key]

    for candidate in candidates:
        key = candidate.lower()
        for field_key, value in lowered_map.items():
            if key in field_key:
                return value

    return None


def _clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", value.replace("\xa0", " ")).strip()


def _extract_date(text: str) -> str | None:
    match = re.search(r"\b\d{2}\.\d{2}\.\d{4}\b", text)
    return match.group(0) if match else None


def _extract_int(text: str) -> int | None:
    match = re.search(r"(\d[\d\s]*)", text)
    if match is None:
        return None
    try:
        return int(match.group(1).replace(" ", ""))
    except ValueError:
        return None


def _safe_int(value: str | None, default: int | None = None) -> int | None:
    if value is None:
        return default

    cleaned = re.sub(r"[^0-9-]", "", value)
    if cleaned == "":
        return default

    try:
        return int(cleaned)
    except ValueError:
        return default


def _law_type_from_href(href: str) -> str:
    lowered = href.lower()
    if "notice223" in lowered:
        return "223-FZ"
    if "notice615" in lowered:
        return "PP-615"
    if "notice44" in lowered or "noticeea44" in lowered:
        return "44-FZ"
    if "/ea44/" in lowered or "/ok44/" in lowered or "/ep44/" in lowered or "/pr44/" in lowered:
        return "44-FZ"
    return "UNKNOWN"


def _parse_money_and_currency(value: str | None) -> tuple[float | None, CurrencyCode]:
    if not value:
        return None, "OTHER"

    currency: CurrencyCode = "OTHER"
    lowered = value.lower()
    if "₽" in value or "руб" in lowered:
        currency = "RUB"
    elif "$" in value or "usd" in lowered:
        currency = "USD"
    elif "€" in value or "eur" in lowered:
        currency = "EUR"

    cleaned = value.replace("\xa0", " ").replace(" ", "")
    cleaned = cleaned.replace(",", ".")
    cleaned = re.sub(r"[^0-9.]", "", cleaned)
    if not cleaned or cleaned == ".":
        return None, currency

    try:
        return round(float(cleaned), 2), currency
    except ValueError:
        return None, currency
