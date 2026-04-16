import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

export interface ProcurementRow {
  id: string;
  noticeInfoId: string;
  noticeUrl: string;
  number: string;
  date: string;
  customer: string;
  subject: string;
  price: number | null;
  currency: string;
  status: 'active' | 'completed' | 'cancelled' | 'planned';
  statusRaw: string;
  law: string;
  region: string;
}

interface ResultsTableProps {
  data: ProcurementRow[];
  isLoading: boolean;
  isStreaming: boolean;
  streamLoaded: number;
  streamExpected: number;
  inn: string;
}

const STATUS_MAP: Record<ProcurementRow['status'], { label: string; color: string; bg: string; border: string }> = {
  active: { label: 'Проводится', color: '#1a5f3a', bg: '#eaf5ee', border: '#b7ddc7' },
  completed: { label: 'Завершено', color: '#374151', bg: '#f3f4f6', border: '#d1d5db' },
  cancelled: { label: 'Отменено', color: '#7f1d1d', bg: '#fef2f2', border: '#fca5a5' },
  planned: { label: 'Планируется', color: '#1e3a8a', bg: '#eff6ff', border: '#bfdbfe' },
};

type SortKey = 'number' | 'date' | 'price';
type SortDir = 'asc' | 'desc';

function formatPrice(value: number | null, currency: string) {
  if (value === null) {
    return '—';
  }
  return `${value.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

function formatDate(dateIso: string) {
  const parsed = new Date(dateIso);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }
  return parsed.toLocaleDateString('ru-RU');
}

export function ResultsTable({
  data,
  isLoading,
  isStreaming,
  streamLoaded,
  streamExpected,
  inn,
}: ResultsTableProps) {
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'date', dir: 'desc' });
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const seenIdsRef = useRef(new Set<string>());
  const prevInnRef = useRef(inn);
  const perPage = 10;

  if (prevInnRef.current !== inn) {
    prevInnRef.current = inn;
    seenIdsRef.current = new Set();
  }

  useEffect(() => {
    setPage(1);
    setExpandedId(null);
  }, [inn]);

  useEffect(() => {
    for (const row of data) {
      seenIdsRef.current.add(row.id);
    }
  }, [data]);

  const sorted = useMemo(() => {
    const copy = [...data];
    copy.sort((left, right) => {
      let compare = 0;
      if (sort.key === 'number') {
        compare = left.number.localeCompare(right.number);
      } else if (sort.key === 'date') {
        compare = left.date.localeCompare(right.date);
      } else if (sort.key === 'price') {
        const l = left.price ?? -1;
        const r = right.price ?? -1;
        compare = l - r;
      }
      return sort.dir === 'asc' ? compare : -compare;
    });
    return copy;
  }, [data, sort]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / perPage));
  const paged = sorted.slice((page - 1) * perPage, page * perPage);

  const toggleSort = (key: SortKey) => {
    setSort((prev) => ({
      key,
      dir: prev.key === key ? (prev.dir === 'asc' ? 'desc' : 'asc') : 'desc',
    }));
    setPage(1);
  };

  const SortIcon = ({ keyName }: { keyName: SortKey }) => (
    <span style={{ marginLeft: 4, opacity: sort.key === keyName ? 1 : 0.3 }}>
      {sort.key === keyName ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
    </span>
  );

  const thStyle: CSSProperties = {
    padding: '9px 12px',
    textAlign: 'left',
    fontSize: 11,
    fontWeight: 600,
    color: '#5a6478',
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    background: '#eef1f7',
    borderBottom: '1.5px solid #c7d2e3',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    userSelect: 'none',
  };

  const tdStyle: CSSProperties = {
    padding: '9px 12px',
    fontSize: 13,
    color: '#1a1f2e',
    borderBottom: '1px solid #e8ecf2',
    verticalAlign: 'top',
  };

  const hasStreamTarget = streamExpected > 0;
  const loaded = hasStreamTarget ? Math.min(streamLoaded, streamExpected) : data.length;
  const progress = hasStreamTarget ? Math.round((loaded / streamExpected) * 100) : 0;

  if (isLoading && data.length === 0) {
    return (
      <div style={{ padding: '48px 0', textAlign: 'center' }}>
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}>
          <circle cx="14" cy="14" r="11" stroke="#dce3ef" strokeWidth="3" />
          <path d="M14 3a11 11 0 0 1 11 11" stroke="#1a3557" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <p style={{ marginTop: 14, fontSize: 13, color: '#8a94a8' }}>Подключаемся к реестру закупок…</p>
        <style>{'@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }'}</style>
      </div>
    );
  }

  if (!inn) {
    return (
      <div style={{ padding: '52px 24px', textAlign: 'center' }}>
        <svg width="48" height="48" viewBox="0 0 48 48" fill="none" style={{ display: 'inline-block', opacity: 0.18 }}>
          <rect x="8" y="10" width="32" height="3" rx="1.5" fill="#1a3557" />
          <rect x="8" y="18" width="24" height="3" rx="1.5" fill="#1a3557" />
          <rect x="8" y="26" width="28" height="3" rx="1.5" fill="#1a3557" />
          <rect x="8" y="34" width="16" height="3" rx="1.5" fill="#1a3557" />
        </svg>
        <p style={{ marginTop: 16, fontSize: 14, color: '#8a94a8' }}>Введите ИНН для поиска закупок</p>
      </div>
    );
  }

  if (data.length === 0 && !isStreaming) {
    return (
      <div style={{ padding: '52px 24px', textAlign: 'center' }}>
        <p style={{ fontSize: 14, color: '#5a6478' }}>По данному ИНН закупок не найдено</p>
        <p style={{ marginTop: 6, fontSize: 12, color: '#a0aab8' }}>Проверьте корректность ИНН или измените фильтры</p>
      </div>
    );
  }

  return (
    <div>
      {isStreaming && hasStreamTarget && (
        <div style={{ borderBottom: '1px solid #e8ecf2', background: '#f9fbff', padding: '8px 12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#5a6478', marginBottom: 5 }}>
            <span>Потоковая загрузка</span>
            <span>
              {loaded}/{streamExpected}
            </span>
          </div>
          <div style={{ position: 'relative', height: 4, borderRadius: 999, background: '#e2e8f3', overflow: 'hidden' }}>
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                height: '100%',
                width: `${Math.max(3, progress)}%`,
                borderRadius: 999,
                background: 'linear-gradient(90deg, #2c5f9e 0%, #4f86c7 100%)',
                transition: 'width 0.18s ease',
              }}
            />
          </div>
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
          <thead>
            <tr>
              <th style={{ ...thStyle, width: 36 }}>#</th>
              <th style={thStyle} onClick={() => toggleSort('number')}>
                Номер <SortIcon keyName="number" />
              </th>
              <th style={thStyle} onClick={() => toggleSort('date')}>
                Дата <SortIcon keyName="date" />
              </th>
              <th style={thStyle}>Заказчик</th>
              <th style={thStyle}>Предмет</th>
              <th style={{ ...thStyle, textAlign: 'right' }} onClick={() => toggleSort('price')}>
                Цена <SortIcon keyName="price" />
              </th>
              <th style={{ ...thStyle, width: 56 }}>Реестр</th>
              <th style={thStyle}>Статус</th>
            </tr>
          </thead>
          <tbody>
            {paged.map((row, index) => {
              const status = STATUS_MAP[row.status];
              const isExpanded = expandedId === row.id;
              const globalIndex = (page - 1) * perPage + index + 1;
              const isNew = !seenIdsRef.current.has(row.id);

              return (
                <Fragment key={row.id}>
                  <tr
                    onClick={() => setExpandedId(isExpanded ? null : row.id)}
                    style={{
                      background: isExpanded ? '#f0f5ff' : index % 2 === 0 ? '#fff' : '#fafbfd',
                      cursor: 'pointer',
                      transition: 'background 0.1s',
                      animation: isNew ? 'rowIn 0.22s ease forwards' : undefined,
                      opacity: isNew ? 0 : 1,
                    }}
                    onMouseEnter={(event) => {
                      (event.currentTarget as HTMLTableRowElement).style.background = '#eef3fb';
                    }}
                    onMouseLeave={(event) => {
                      (event.currentTarget as HTMLTableRowElement).style.background = isExpanded ? '#f0f5ff' : index % 2 === 0 ? '#fff' : '#fafbfd';
                    }}
                  >
                    <td style={{ ...tdStyle, color: '#a0aab8', fontSize: 12 }}>{globalIndex}</td>
                    <td style={tdStyle}>
                      <a
                        href={row.noticeUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(event) => event.stopPropagation()}
                        style={{
                          fontFamily: "'SF Mono', 'Fira Code', monospace",
                          fontSize: 12,
                          color: '#1a3557',
                          letterSpacing: '-0.01em',
                          textDecoration: 'none',
                          borderBottom: '1px dotted #1a3557',
                        }}
                      >
                        {row.number}
                      </a>
                    </td>
                    <td style={{ ...tdStyle, whiteSpace: 'nowrap', color: '#5a6478' }}>{formatDate(row.date)}</td>
                    <td style={{ ...tdStyle, maxWidth: 200 }}>
                      <div style={{ lineHeight: 1.4 }}>{row.customer}</div>
                      <div style={{ fontSize: 11, color: '#8a94a8', marginTop: 2 }}>{row.region}</div>
                    </td>
                    <td style={{ ...tdStyle, maxWidth: 220 }}>
                      <div
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: isExpanded ? 'normal' : 'nowrap',
                          lineHeight: 1.4,
                        }}
                      >
                        {row.subject}
                      </div>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatPrice(row.price, row.currency)}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: '#1a3557',
                          background: '#e8f0fb',
                          padding: '2px 6px',
                          borderRadius: 3,
                          letterSpacing: '0.02em',
                        }}
                      >
                        {row.law}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      <span
                        style={{
                          display: 'inline-block',
                          fontSize: 11,
                          fontWeight: 500,
                          color: status.color,
                          background: status.bg,
                          border: `1px solid ${status.border}`,
                          padding: '2px 7px',
                          borderRadius: 3,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {status.label}
                      </span>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr style={{ background: '#f0f5ff' }}>
                      <td colSpan={8} style={{ padding: '12px 16px 14px 48px', borderBottom: '1px solid #dce3ef' }}>
                        <div className="flex flex-wrap gap-6">
                          <div>
                            <div style={{ fontSize: 10, color: '#8a94a8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>
                              Регион
                            </div>
                            <div style={{ fontSize: 13, color: '#1a1f2e' }}>{row.region}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10, color: '#8a94a8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>
                              Notice ID
                            </div>
                            <div style={{ fontFamily: 'monospace', fontSize: 13, color: '#1a3557' }}>{row.noticeInfoId}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10, color: '#8a94a8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>
                              Полное наименование предмета
                            </div>
                            <div style={{ fontSize: 13, color: '#1a1f2e', maxWidth: 480, lineHeight: 1.5 }}>{row.subject}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: 10, color: '#8a94a8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>
                              Исходный статус
                            </div>
                            <div style={{ fontSize: 13, color: '#1a1f2e', maxWidth: 280, lineHeight: 1.5 }}>{row.statusRaw || '—'}</div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderTop: '1px solid #e8ecf2',
            background: '#fafbfd',
          }}
        >
          <span style={{ fontSize: 12, color: '#8a94a8' }}>
            Стр. {page} из {totalPages} · {data.length} записей
          </span>
          <div className="flex gap-1">
            <button
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page === 1}
              style={{
                border: '1px solid #c7d2e3',
                borderRadius: 3,
                padding: '4px 10px',
                fontSize: 12,
                background: '#fff',
                color: page === 1 ? '#c7d2e3' : '#5a6478',
                cursor: page === 1 ? 'default' : 'pointer',
              }}
            >
              ← Пред.
            </button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
              const start = Math.max(1, Math.min(page - 2, totalPages - 4));
              const p = start + idx;
              return (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  style={{
                    border: `1px solid ${p === page ? '#1a3557' : '#c7d2e3'}`,
                    borderRadius: 3,
                    padding: '4px 9px',
                    fontSize: 12,
                    background: p === page ? '#1a3557' : '#fff',
                    color: p === page ? '#e8f0fb' : '#5a6478',
                    cursor: 'pointer',
                    minWidth: 30,
                  }}
                >
                  {p}
                </button>
              );
            })}
            <button
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={page === totalPages}
              style={{
                border: '1px solid #c7d2e3',
                borderRadius: 3,
                padding: '4px 10px',
                fontSize: 12,
                background: '#fff',
                color: page === totalPages ? '#c7d2e3' : '#5a6478',
                cursor: page === totalPages ? 'default' : 'pointer',
              }}
            >
              След. →
            </button>
          </div>
        </div>
      )}
      <style>{'@keyframes rowIn { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: translateY(0); } }'}</style>
    </div>
  );
}
