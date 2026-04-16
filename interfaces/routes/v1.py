import logging
import json

from fastapi import APIRouter, HTTPException, Query, Response
from fastapi.responses import StreamingResponse

from core.schemas.procurements import (
    ProcurementExportFilters,
    ProcurementHistoryResponse,
    ProcurementSearchRequest,
    ProcurementSearchResponse,
)
from core.services.procurement_service import ProcurementService
from infrastructure.gateway import procurement_gateway
from infrastructure.storage import procurement_cache, procurement_meta_store

v1_router = APIRouter(prefix="/v1", tags=["v1"])
logger = logging.getLogger(__name__)

procurement_service = ProcurementService(
    procurement_gateway,
    procurement_cache,
    procurement_meta_store,
)


@v1_router.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok"}


@v1_router.post("/procurements/search", response_model=ProcurementSearchResponse)
async def search_procurements(request: ProcurementSearchRequest) -> ProcurementSearchResponse:
    try:
        return await procurement_service.search(request)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    except Exception:
        logger.exception("Failed to fetch procurements")
        raise HTTPException(
            status_code=502,
            detail="Не удалось получить закупки из источника.",
        ) from None


@v1_router.post("/procurements/search/stream")
async def search_procurements_stream(request: ProcurementSearchRequest) -> StreamingResponse:
    async def event_stream():
        try:
            async for event in procurement_service.search_stream(request):
                yield (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")
        except ValueError as exc:
            yield (
                json.dumps(
                    {"type": "error", "detail": str(exc)},
                    ensure_ascii=False,
                )
                + "\n"
            ).encode("utf-8")
        except Exception:
            logger.exception("Failed to stream procurements")
            yield (
                json.dumps(
                    {"type": "error", "detail": "Не удалось получить закупки из источника."},
                    ensure_ascii=False,
                )
                + "\n"
            ).encode("utf-8")

    return StreamingResponse(
        event_stream(),
        media_type="application/x-ndjson; charset=utf-8",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@v1_router.get("/procurements/history", response_model=ProcurementHistoryResponse)
async def get_procurement_history(limit: int = Query(default=20, ge=1, le=200)) -> ProcurementHistoryResponse:
    return await procurement_service.get_history(limit=limit)


@v1_router.get("/procurements/export")
async def export_procurements(
    search_key: str,
    format: str = Query(default="csv", pattern="^(csv|json|xlsx)$"),
    law_type: str | None = None,
    customer_name_contains: str | None = None,
    status_contains: str | None = None,
    title_contains: str | None = None,
    min_price: float | None = Query(default=None, ge=0),
    max_price: float | None = Query(default=None, ge=0),
) -> Response:
    filters = ProcurementExportFilters(
        law_type=law_type,
        customer_name_contains=customer_name_contains,
        status_contains=status_contains,
        title_contains=title_contains,
        min_price=min_price,
        max_price=max_price,
    )

    try:
        content, media_type, filename = await procurement_service.export(
            search_key=search_key,
            fmt=format,
            filters=filters,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Поисковая сессия не найдена.") from None
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
