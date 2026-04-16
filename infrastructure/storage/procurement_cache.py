from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from aiocache import Cache


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _to_iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat()


def _from_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


class ProcurementCache:
    def __init__(self, ttl_sec: int = 600) -> None:
        self.ttl_sec = max(ttl_sec, 60)
        self._cache: Cache | None = None

    async def start(self) -> None:
        if self._cache is None:
            self._cache = Cache(Cache.MEMORY)

    async def close(self) -> None:
        if self._cache is not None:
            await self._cache.close()
            self._cache = None

    async def get_notice(self, notice_info_id: str) -> tuple[dict[str, Any], datetime] | None:
        payload = await self._get_wrapped(self._notice_key(notice_info_id))
        if payload is None:
            return None
        return payload

    async def set_notice(self, notice_info_id: str, payload: dict[str, Any]) -> datetime:
        cached_at = _now()
        await self._set_wrapped(self._notice_key(notice_info_id), payload, cached_at)
        return cached_at

    async def get_search(self, search_key: str) -> tuple[dict[str, Any], datetime] | None:
        payload = await self._get_wrapped(self._search_key(search_key))
        if payload is None:
            return None
        return payload

    async def set_search(self, search_key: str, payload: dict[str, Any]) -> datetime:
        cached_at = _now()
        await self._set_wrapped(self._search_key(search_key), payload, cached_at)
        return cached_at

    async def _set_wrapped(
        self,
        cache_key: str,
        payload: dict[str, Any],
        cached_at: datetime,
    ) -> None:
        cache = await self._ensure_cache()
        await cache.set(
            cache_key,
            {"payload": payload, "cached_at": _to_iso(cached_at)},
            ttl=self.ttl_sec,
        )

    async def _get_wrapped(self, cache_key: str) -> tuple[dict[str, Any], datetime] | None:
        cache = await self._ensure_cache()
        raw = await cache.get(cache_key)
        if not isinstance(raw, dict):
            return None

        payload = raw.get("payload")
        if not isinstance(payload, dict):
            return None

        cached_at = _from_iso(raw.get("cached_at")) or _now()
        return payload, cached_at

    async def _ensure_cache(self) -> Cache:
        if self._cache is None:
            await self.start()
        if self._cache is None:
            raise RuntimeError("Cache is not initialized")
        return self._cache

    @staticmethod
    def _notice_key(notice_info_id: str) -> str:
        return f"notice:{notice_info_id}"

    @staticmethod
    def _search_key(search_key: str) -> str:
        return f"search:{search_key}"
