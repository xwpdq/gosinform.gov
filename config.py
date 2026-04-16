import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


def _get_int_env(name: str, default: int) -> int:
    raw_value = os.getenv(name)
    if raw_value is None or raw_value.strip() == "":
        return default
    try:
        return int(raw_value)
    except ValueError as exc:
        raise ValueError(f"Environment variable '{name}' must be an integer.") from exc


def _get_bool_env(name: str, default: bool) -> bool:
    raw_value = os.getenv(name)
    if raw_value is None or raw_value.strip() == "":
        return default
    return raw_value.strip().lower() in {"1", "true", "yes", "on"}


def _get_list_env(name: str, default: str) -> list[str]:
    raw_value = os.getenv(name, default)
    return [item.strip() for item in raw_value.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    APP_NAME: str
    APP_VERSION: str
    APP_HOST: str
    APP_PORT: int
    APP_RELOAD: bool
    API_PREFIX: str
    FRONTEND_ORIGINS: list[str]

    ZAKUPKI_BASE_URL: str
    ZAKUPKI_SEARCH_PATH: str
    ZAKUPKI_TIMEOUT_SEC: int
    ZAKUPKI_RETRIES: int
    ZAKUPKI_USER_AGENT: str
    ZAKUPKI_PROXY_URL: str | None
    ZAKUPKI_ALLOW_INSECURE_SSL: bool
    ZAKUPKI_MAX_NOTICE_CONCURRENCY: int

    CACHE_FILE_PATH: Path
    CACHE_TTL_SEC: int
    CACHE_HISTORY_LIMIT: int
    EXPORT_SNAPSHOT_TTL_SEC: int

    @classmethod
    def from_env(cls) -> "Settings":
        cache_file_path = os.getenv("CACHE_FILE_PATH", "./data/procurement_cache.json")

        return cls(
            APP_NAME=os.getenv("APP_NAME", "Госзакупки Explorer"),
            APP_VERSION=os.getenv("APP_VERSION", "1.0.0"),
            APP_HOST=os.getenv("APP_HOST", "127.0.0.1"),
            APP_PORT=_get_int_env("APP_PORT", 8000),
            APP_RELOAD=_get_bool_env("APP_RELOAD", False),
            API_PREFIX=os.getenv("API_PREFIX", "/api"),
            FRONTEND_ORIGINS=_get_list_env(
                "FRONTEND_ORIGINS",
                "http://localhost:3000,http://localhost:5173",
            ),
            ZAKUPKI_BASE_URL=os.getenv("ZAKUPKI_BASE_URL", "https://zakupki.gov.ru"),
            ZAKUPKI_SEARCH_PATH=os.getenv(
                "ZAKUPKI_SEARCH_PATH",
                "/epz/order/extendedsearch/results.html",
            ),
            ZAKUPKI_TIMEOUT_SEC=_get_int_env("ZAKUPKI_TIMEOUT_SEC", 25),
            ZAKUPKI_RETRIES=_get_int_env("ZAKUPKI_RETRIES", 3),
            ZAKUPKI_USER_AGENT=os.getenv(
                "ZAKUPKI_USER_AGENT",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
            ),
            ZAKUPKI_PROXY_URL=os.getenv("ZAKUPKI_PROXY_URL") or None,
            ZAKUPKI_ALLOW_INSECURE_SSL=_get_bool_env(
                "ZAKUPKI_ALLOW_INSECURE_SSL",
                True,
            ),
            ZAKUPKI_MAX_NOTICE_CONCURRENCY=max(
                1,
                _get_int_env("ZAKUPKI_MAX_NOTICE_CONCURRENCY", 6),
            ),
            CACHE_FILE_PATH=Path(cache_file_path).expanduser().resolve(),
            CACHE_TTL_SEC=max(300, min(900, _get_int_env("CACHE_TTL_SEC", 600))),
            CACHE_HISTORY_LIMIT=max(10, _get_int_env("CACHE_HISTORY_LIMIT", 50)),
            EXPORT_SNAPSHOT_TTL_SEC=max(300, _get_int_env("EXPORT_SNAPSHOT_TTL_SEC", 86400)),
        )


settings = Settings.from_env()
