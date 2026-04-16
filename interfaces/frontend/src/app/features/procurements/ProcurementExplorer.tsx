import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchHistory, streamProcurements } from './api';
import { ExportButtons } from './components/ExportButtons';
import { Filters, type FiltersState } from './components/Filters';
import { Header } from './components/Header';
import { QueryHistory, type HistoryEntry } from './components/QueryHistory';
import { ResultsTable, type ProcurementRow } from './components/ResultsTable';
import { SearchBar } from './components/SearchBar';
import type { ProcurementItem, ProcurementSearchRequest, TableFilters } from './types';

const DEFAULT_FILTERS: FiltersState = {
  laws: ['44', '223', '615'],
  amountMin: '',
  amountMax: '',
  currency: 'RUB',
  dateFrom: '',
  dateTo: '',
  status: '',
};

const COMPANY_LABELS: Record<string, string> = {
  '1326198661': 'ГАУ РМ «Госинформ»',
  '7707083893': 'Сбербанк России',
  '7736207543': 'Газпром',
  '7805468790': 'Комитет СПб',
};

function toApiDate(value: string): string | null {
  if (!value) {
    return null;
  }
  const [yyyy, mm, dd] = value.split('-');
  if (!yyyy || !mm || !dd) {
    return null;
  }
  return `${dd}.${mm}.${yyyy}`;
}

function toIsoDate(value: string | null): string {
  if (!value) {
    return '';
  }
  const [dd, mm, yyyy] = value.split('.');
  if (!dd || !mm || !yyyy) {
    return '';
  }
  return `${yyyy}-${mm}-${dd}`;
}

function detectStatus(rawStatus: string | null): ProcurementRow['status'] {
  if (!rawStatus) {
    return 'active';
  }
  const lowered = rawStatus.toLowerCase();
  if (lowered.includes('отмен')) {
    return 'cancelled';
  }
  if (lowered.includes('заверш') || lowered.includes('исполн') || lowered.includes('подвед')) {
    return 'completed';
  }
  if (lowered.includes('план')) {
    return 'planned';
  }
  return 'active';
}

function mapLawToShort(value: ProcurementItem['law_type']): string {
  if (value === '44-FZ') {
    return '44';
  }
  if (value === '223-FZ') {
    return '223';
  }
  if (value === 'PP-615') {
    return '615';
  }
  return '—';
}

function mapLawToApi(value: string): string {
  if (value === '44') {
    return '44-FZ';
  }
  if (value === '223') {
    return '223-FZ';
  }
  if (value === '615') {
    return 'PP-615';
  }
  return '';
}

function mapCurrencyToId(value: string): number {
  if (value === 'RUB') {
    return 1;
  }
  if (value === 'USD') {
    return 2;
  }
  if (value === 'EUR') {
    return 3;
  }
  if (value === 'CNY') {
    return 4;
  }
  return -1;
}

function parseNumber(value: string): number | null {
  if (!value.trim()) {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

function getRegion(rawFields: Record<string, unknown>): string {
  const candidates = ['Место нахождения', 'Адрес', 'Регион'];
  for (const key of candidates) {
    const value = rawFields[key];
    if (typeof value === 'string' && value.trim() !== '') {
      return value;
    }
  }
  return 'Не указан';
}

function mapItem(item: ProcurementItem): ProcurementRow {
  return {
    id: item.notice_info_id,
    noticeInfoId: item.notice_info_id,
    noticeUrl: item.notice_url,
    number: item.registry_number || item.notice_info_id,
    date: toIsoDate(item.publish_date),
    customer: item.customer_name || 'Не указан',
    subject: item.title || 'Без названия',
    price: item.start_price,
    currency: item.currency === 'OTHER' ? 'RUB' : item.currency,
    status: detectStatus(item.status),
    statusRaw: item.status || 'Не указан',
    law: mapLawToShort(item.law_type),
    region: getRegion(item.raw_fields),
  };
}

function applyFilters(data: ProcurementRow[], filters: FiltersState): ProcurementRow[] {
  return data.filter((row) => {
    if (!filters.laws.includes(row.law)) {
      return false;
    }
    if (filters.currency && filters.currency !== row.currency) {
      return false;
    }

    const minAmount = parseNumber(filters.amountMin);
    const maxAmount = parseNumber(filters.amountMax);

    if (minAmount !== null && (row.price === null || row.price < minAmount)) {
      return false;
    }
    if (maxAmount !== null && (row.price === null || row.price > maxAmount)) {
      return false;
    }
    if (filters.dateFrom && row.date < filters.dateFrom) {
      return false;
    }
    if (filters.dateTo && row.date > filters.dateTo) {
      return false;
    }
    if (filters.status && row.status !== filters.status) {
      return false;
    }
    return true;
  });
}

function buildExportFilters(filters: FiltersState): TableFilters {
  const singleLaw = filters.laws.length === 1 ? mapLawToApi(filters.laws[0]) : '';

  let statusContains = '';
  if (filters.status === 'completed') {
    statusContains = 'заверш';
  }
  if (filters.status === 'cancelled') {
    statusContains = 'отмен';
  }
  if (filters.status === 'planned') {
    statusContains = 'план';
  }

  return {
    law_type: singleLaw,
    customer_name_contains: '',
    status_contains: statusContains,
    title_contains: '',
    min_price: filters.amountMin,
    max_price: filters.amountMax,
  };
}

function validateInn(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  if (!digits) {
    return 'Введите ИНН';
  }
  if (digits.length !== 10 && digits.length !== 12) {
    return 'ИНН должен содержать 10 или 12 цифр';
  }
  return null;
}

export function ProcurementExplorer() {
  const [inn, setInn] = useState('');
  const [rawData, setRawData] = useState<ProcurementRow[]>([]);
  const [filters, setFilters] = useState<FiltersState>(DEFAULT_FILTERS);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamLoaded, setStreamLoaded] = useState(0);
  const [streamExpected, setStreamExpected] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searchKey, setSearchKey] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [totalFound, setTotalFound] = useState(0);
  const [pagesScanned, setPagesScanned] = useState(0);
  const [isPartial, setIsPartial] = useState(false);

  const streamControllerRef = useRef<AbortController | null>(null);
  const seenItemsRef = useRef<Set<string>>(new Set());

  const filtered = useMemo(() => applyFilters(rawData, filters), [rawData, filters]);
  const exportFilters = useMemo(() => buildExportFilters(filters), [filters]);

  const loadHistory = useCallback(async () => {
    try {
      const payload = await fetchHistory(20);
      const mapped: HistoryEntry[] = payload.entries.map((entry) => ({
        inn: entry.search_string,
        timestamp: entry.created_at,
        resultsCount: entry.total_found,
        label: COMPANY_LABELS[entry.search_string],
      }));
      setHistory(mapped);
    } catch {
      setHistory([]);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    return () => {
      if (streamControllerRef.current) {
        streamControllerRef.current.abort();
      }
    };
  }, []);

  const handleSearch = useCallback(
    async (searchInn: string) => {
      const validation = validateInn(searchInn);
      if (validation) {
        setError(validation);
        return;
      }

      if (streamControllerRef.current) {
        streamControllerRef.current.abort();
      }

      const controller = new AbortController();
      streamControllerRef.current = controller;
      seenItemsRef.current = new Set();

      setIsLoading(true);
      setIsStreaming(false);
      setInn(searchInn);
      setError(null);
      setRawData([]);
      setSearchKey(null);
      setFromCache(false);
      setWarnings([]);
      setTotalFound(0);
      setPagesScanned(0);
      setIsPartial(false);
      setStreamLoaded(0);
      setStreamExpected(0);

      const requestPayload: ProcurementSearchRequest = {
        inn: searchInn,
        raw_query_url: null,
        filters: {
          laws: {
            fz44: filters.laws.includes('44'),
            fz223: filters.laws.includes('223'),
            pp_rf_615: filters.laws.includes('615'),
          },
          price_from: parseNumber(filters.amountMin),
          price_to: parseNumber(filters.amountMax),
          currency_id: mapCurrencyToId(filters.currency),
          publish_date_from: toApiDate(filters.dateFrom),
          publish_date_to: toApiDate(filters.dateTo),
          appl_submission_close_date_from: null,
          appl_submission_close_date_to: null,
          sort_by: 'UPDATE_DATE',
          sort_direction_desc: true,
          search_filter: 'Дата размещения',
          records_per_page: 10,
        },
        fetch_all_pages: true,
        refresh_cache: false,
      };

      try {
        await streamProcurements(
          requestPayload,
          {
            onMeta: (event) => {
              setSearchKey(event.search_key);
              setWarnings(event.warnings);
              setFromCache(event.from_cache);
              setTotalFound(event.total_found);
              setPagesScanned(event.pages_scanned);
              setStreamExpected(event.total_items);
              setIsLoading(false);
              setIsStreaming(event.total_items > 0);
            },
            onItem: (event) => {
              const noticeId = event.item.notice_info_id;
              if (seenItemsRef.current.has(noticeId)) {
                return;
              }
              seenItemsRef.current.add(noticeId);
              setRawData((previous) => [...previous, mapItem(event.item)]);
              setStreamLoaded(event.index);
            },
            onWarning: (event) => {
              setWarnings((previous) => [...previous, event.detail]);
            },
            onComplete: (event) => {
              setSearchKey(event.search_key);
              setWarnings(event.warnings);
              setFromCache(event.from_cache);
              setTotalFound(event.total_found);
              setPagesScanned(event.pages_scanned);
              setIsPartial(event.is_partial);
              setStreamLoaded(event.items_count);
              setIsLoading(false);
              setIsStreaming(false);
              void loadHistory();
            },
            onError: (event) => {
              setError(`Ошибка поиска: ${event.detail}`);
              setIsLoading(false);
              setIsStreaming(false);
            },
          },
          controller.signal,
        );
      } catch (searchError) {
        if (!controller.signal.aborted) {
          const message = searchError instanceof Error ? searchError.message : 'Неизвестная ошибка';
          setError(`Ошибка поиска: ${message}`);
        }
      } finally {
        if (streamControllerRef.current === controller) {
          streamControllerRef.current = null;
        }
        setIsLoading(false);
        setIsStreaming(false);
      }
    },
    [filters, loadHistory],
  );

  const handleClearHistory = () => {
    setHistory([]);
  };

  const totalAmount = filtered.reduce((sum, row) => sum + (row.price ?? 0), 0);
  const avgAmount = filtered.length ? totalAmount / filtered.length : 0;

  return (
    <div style={{ minHeight: '100vh', background: '#f4f6fb', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <SearchBar onSearch={handleSearch} isLoading={isLoading || isStreaming} currentInn={inn} />
      {inn && <Filters filters={filters} onChange={setFilters} onReset={() => setFilters(DEFAULT_FILTERS)} totalFound={filtered.length} />}

      <main style={{ flex: 1 }} className="max-w-screen-xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-5">
        <div className="flex gap-5 flex-col lg:flex-row items-start">
          <div style={{ flex: 1, minWidth: 0 }}>
            {inn && !isLoading && rawData.length > 0 && (
              <div
                style={{
                  background: '#fff',
                  border: '1px solid #dce3ef',
                  borderRadius: '4px 4px 0 0',
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div>
                    <span style={{ fontSize: 11, color: '#8a94a8', marginRight: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>ИНН:</span>
                    <span
                      style={{
                        fontFamily: "'SF Mono', 'Fira Code', monospace",
                        fontSize: 14,
                        color: '#1a3557',
                        fontWeight: 600,
                        letterSpacing: '0.04em',
                      }}
                    >
                      {inn}
                    </span>
                    {COMPANY_LABELS[inn] && <span style={{ marginLeft: 10, fontSize: 13, color: '#5a6478' }}>— {COMPANY_LABELS[inn]}</span>}
                  </div>
                </div>
                <ExportButtons searchKey={searchKey} filters={exportFilters} rowsCount={filtered.length} />
              </div>
            )}

            <div
              style={{
                background: '#fff',
                border: '1px solid #dce3ef',
                borderTop: inn && !isLoading && rawData.length > 0 ? 'none' : '1px solid #dce3ef',
                borderRadius: inn && !isLoading && rawData.length > 0 ? '0 0 4px 4px' : 4,
                overflow: 'hidden',
              }}
            >
              <ResultsTable
                data={filtered}
                isLoading={isLoading}
                isStreaming={isStreaming}
                streamLoaded={streamLoaded}
                streamExpected={streamExpected}
                inn={inn}
              />
            </div>

            {error && (
              <div style={{ marginTop: 10, fontSize: 13, color: '#b43131', background: '#fff0f0', border: '1px solid #efc8c8', borderRadius: 4, padding: '8px 12px' }}>
                {error}
              </div>
            )}

            {!isLoading && warnings.length > 0 && (
              <div style={{ marginTop: 10, fontSize: 12, color: '#7f5b13', background: '#fff8e9', border: '1px solid #ecd8a4', borderRadius: 4, padding: '8px 12px' }}>
                {warnings.slice(0, 3).join(' · ')}
              </div>
            )}

            {!isLoading && filtered.length > 0 && (
              <div style={{ marginTop: 12, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                {[
                  { label: 'Всего закупок', value: filtered.length.toLocaleString('ru-RU') },
                  {
                    label: 'Общая сумма',
                    value: `${totalAmount.toLocaleString('ru-RU', { maximumFractionDigits: 0 })} ₽`,
                  },
                  {
                    label: 'Средняя цена',
                    value: `${avgAmount.toLocaleString('ru-RU', { maximumFractionDigits: 0 })} ₽`,
                  },
                  {
                    label: 'Покрытие',
                    value: totalFound ? `${rawData.length}/${totalFound}` : String(rawData.length),
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    style={{
                      background: '#fff',
                      border: '1px solid #dce3ef',
                      borderRadius: 4,
                      padding: '10px 16px',
                      minWidth: 140,
                    }}
                  >
                    <div style={{ fontSize: 10, color: '#8a94a8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>{stat.label}</div>
                    <div style={{ fontSize: 18, color: '#1a3557', fontVariantNumeric: 'tabular-nums' }}>{stat.value}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ width: '100%', maxWidth: 260, flexShrink: 0 }} className="lg:w-64">
            <QueryHistory history={history} onSelect={(selectedInn) => void handleSearch(selectedInn)} onClear={handleClearHistory} currentInn={inn} />

            {!inn && history.length === 0 && (
              <div
                style={{
                  background: '#fff',
                  border: '1px solid #dce3ef',
                  borderRadius: 4,
                  padding: '14px',
                  marginTop: 0,
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#5a6478',
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    marginBottom: 10,
                  }}
                >
                  Примеры ИНН
                </div>
                {Object.entries(COMPANY_LABELS).map(([demoInn, label]) => (
                  <button
                    key={demoInn}
                    onClick={() => void handleSearch(demoInn)}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      background: 'transparent',
                      border: 'none',
                      padding: '7px 0',
                      borderBottom: '1px solid #f0f2f7',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontFamily: 'monospace', fontSize: 13, color: '#1a3557' }}>{demoInn}</div>
                    <div style={{ fontSize: 11, color: '#8a94a8', marginTop: 1 }}>{label}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
