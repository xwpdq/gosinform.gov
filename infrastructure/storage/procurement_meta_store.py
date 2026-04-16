from __future__ import annotations

import asyncio
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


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


class ProcurementMetaStore:
    def __init__(
        self,
        file_path: Path,
        history_limit: int = 50,
        export_snapshot_ttl_sec: int = 86400,
    ) -> None:
        self.file_path = file_path
        self.history_limit = max(history_limit, 10)
        self.export_snapshot_ttl_sec = max(export_snapshot_ttl_sec, 60)
        self._lock = asyncio.Lock()

    async def start(self) -> None:
        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        if not self.file_path.exists():
            await self._write(self._default_payload())

    async def close(self) -> None:
        return None

    async def append_history(self, payload: dict[str, Any]) -> None:
        async with self._lock:
            data = await self._read()
            self._prune_expired_snapshots(data)
            history = data["search_history"]
            history.insert(0, payload)
            data["search_history"] = history[: self.history_limit]
            await self._write(data)

    async def get_history(self, limit: int = 20) -> list[dict[str, Any]]:
        async with self._lock:
            data = await self._read()
            changed = self._prune_expired_snapshots(data)
            if changed:
                await self._write(data)
            return list(data["search_history"][: max(1, limit)])

    async def set_export_snapshot(self, search_key: str, payload: dict[str, Any]) -> datetime:
        async with self._lock:
            data = await self._read()
            self._prune_expired_snapshots(data)
            created_at = _now()
            expires_at = created_at + timedelta(seconds=self.export_snapshot_ttl_sec)
            data["export_snapshots"][search_key] = {
                "payload": payload,
                "created_at": _to_iso(created_at),
                "expires_at": _to_iso(expires_at),
            }
            await self._write(data)
            return created_at

    async def get_export_snapshot(self, search_key: str) -> tuple[dict[str, Any], datetime] | None:
        async with self._lock:
            data = await self._read()
            changed = self._prune_expired_snapshots(data)

            snapshot = data["export_snapshots"].get(search_key)
            if snapshot is None:
                if changed:
                    await self._write(data)
                return None

            payload = snapshot.get("payload")
            if not isinstance(payload, dict):
                data["export_snapshots"].pop(search_key, None)
                await self._write(data)
                return None

            created_at = _from_iso(snapshot.get("created_at")) or _now()
            if changed:
                await self._write(data)
            return payload, created_at

    async def _read(self) -> dict[str, Any]:
        if not self.file_path.exists():
            return self._default_payload()

        try:
            raw = self.file_path.read_text(encoding="utf-8")
            data = json.loads(raw)
        except (OSError, json.JSONDecodeError):
            return self._default_payload()

        if not isinstance(data, dict):
            return self._default_payload()

        out = self._default_payload()
        history = data.get("search_history")
        snapshots = data.get("export_snapshots")

        if isinstance(history, list):
            out["search_history"] = history
        if isinstance(snapshots, dict):
            out["export_snapshots"] = snapshots

        return out

    async def _write(self, payload: dict[str, Any]) -> None:
        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        temp_path = self.file_path.with_suffix(self.file_path.suffix + ".tmp")
        encoded = json.dumps(payload, ensure_ascii=False, indent=2)
        temp_path.write_text(encoded, encoding="utf-8")
        temp_path.replace(self.file_path)

    @staticmethod
    def _default_payload() -> dict[str, Any]:
        return {
            "search_history": [],
            "export_snapshots": {},
        }

    @staticmethod
    def _prune_expired_snapshots(payload: dict[str, Any]) -> bool:
        snapshots = payload.get("export_snapshots")
        if not isinstance(snapshots, dict):
            payload["export_snapshots"] = {}
            return True

        now = _now()
        to_delete: list[str] = []

        for key, value in snapshots.items():
            if not isinstance(value, dict):
                to_delete.append(key)
                continue
            expires_at = _from_iso(value.get("expires_at"))
            if expires_at is None or now >= expires_at:
                to_delete.append(key)

        for key in to_delete:
            snapshots.pop(key, None)

        return bool(to_delete)
