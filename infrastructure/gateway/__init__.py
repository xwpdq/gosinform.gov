from config import settings
from infrastructure.gateway.zakupki import ZakupkiGateway

procurement_gateway = ZakupkiGateway(
    base_url=settings.ZAKUPKI_BASE_URL,
    search_path=settings.ZAKUPKI_SEARCH_PATH,
    timeout_sec=settings.ZAKUPKI_TIMEOUT_SEC,
    retries=settings.ZAKUPKI_RETRIES,
    user_agent=settings.ZAKUPKI_USER_AGENT,
    proxy_url=settings.ZAKUPKI_PROXY_URL,
    allow_insecure_ssl=settings.ZAKUPKI_ALLOW_INSECURE_SSL,
    max_notice_concurrency=settings.ZAKUPKI_MAX_NOTICE_CONCURRENCY,
)

__all__ = ("ZakupkiGateway", "procurement_gateway")
