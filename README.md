# Госзакупки Explorer

Веб-сервис на `FastAPI + React` для поиска закупок `zakupki.gov.ru` по ИНН и фильтрам, с парсингом карточек, историей запросов и экспортом.

## Возможности

- Поиск по ИНН + расширенным фильтрам (44-ФЗ, 223-ФЗ, ПП РФ 615, цена, даты, валюта)
- Импорт полного URL поиска с `zakupki.gov.ru` и автозаполнение фильтров
- Обход нескольких страниц выдачи
- Парсинг карточек закупок (общие сведения, лоты, документы)
- Потоковая выдача результатов в интерфейс по мере обработки карточек
- Горячий кэш карточек и поиска в RAM (`aiocache`, `TTL 5–15 минут`, по умолчанию 10)
- Персистентные история запросов и export-снимки (`JSON`, export TTL по умолчанию 24ч)
- Экспорт в `CSV`, `JSON`, `XLSX`

## Быстрый старт

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt

cd interfaces/frontend
npm install
npm run build
cd ../..

python main.py
```

Приложение по умолчанию: `http://127.0.0.1:8000`

Очистка mini-DB под ноль:

```bash
python scripts/reset_project_db.py
```

## Переменные окружения

Ключевые настройки (см. `.env`):

- `ZAKUPKI_PROXY_URL` — SOCKS5/HTTP proxy для доступа к `zakupki.gov.ru`
- `ZAKUPKI_ALLOW_INSECURE_SSL` — отключение strict SSL проверки при нестабильной цепочке сертификатов через прокси
- `CACHE_TTL_SEC` — TTL RAM-кэша (автоматически ограничивается диапазоном `300..900`)
- `CACHE_FILE_PATH` — путь к JSON meta-store (история + export snapshots)
- `ZAKUPKI_MAX_NOTICE_CONCURRENCY` — параллелизм загрузки карточек
- `EXPORT_SNAPSHOT_TTL_SEC` — срок жизни export-снимка в JSON (по умолчанию `86400`)

## API

- `POST /api/v1/procurements/search`
- `POST /api/v1/procurements/search/stream`
- `GET /api/v1/procurements/history`
- `GET /api/v1/procurements/export`
