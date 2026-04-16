import type { CSSProperties } from 'react';

export interface FiltersState {
  laws: string[];
  amountMin: string;
  amountMax: string;
  currency: string;
  dateFrom: string;
  dateTo: string;
  status: string;
}

interface FiltersProps {
  filters: FiltersState;
  onChange: (filters: FiltersState) => void;
  onReset: () => void;
  totalFound: number;
}

const LAW_OPTIONS = [
  { key: '44', label: '44-ФЗ' },
  { key: '223', label: '223-ФЗ' },
  { key: '615', label: 'ПП 615' },
];

const CURRENCY_OPTIONS = ['RUB', 'USD', 'EUR', 'CNY'];

const STATUS_OPTIONS = [
  { value: '', label: 'Все статусы' },
  { value: 'active', label: 'Проводится' },
  { value: 'completed', label: 'Завершено' },
  { value: 'cancelled', label: 'Отменено' },
  { value: 'planned', label: 'Планируется' },
];

const inputStyle: CSSProperties = {
  border: '1.5px solid #c7d2e3',
  borderRadius: 4,
  padding: '6px 10px',
  fontSize: 13,
  color: '#1a1f2e',
  background: '#fafbfd',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 10,
  fontWeight: 500,
  color: '#5a6478',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  marginBottom: 5,
};

export function Filters({ filters, onChange, onReset, totalFound }: FiltersProps) {
  const toggleLaw = (key: string) => {
    const next = filters.laws.includes(key) ? filters.laws.filter((law) => law !== key) : [...filters.laws, key];
    onChange({ ...filters, laws: next });
  };

  const hasActiveFilters =
    filters.laws.length < 3 ||
    filters.amountMin ||
    filters.amountMax ||
    filters.currency !== 'RUB' ||
    filters.dateFrom ||
    filters.dateTo ||
    filters.status;

  return (
    <div
      style={{
        background: '#f5f7fb',
        borderBottom: '1px solid #dce3ef',
        padding: '14px 0',
      }}
    >
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap gap-4 items-end">
          <div>
            <span style={labelStyle}>Реестр</span>
            <div className="flex gap-1">
              {LAW_OPTIONS.map((option) => {
                const active = filters.laws.includes(option.key);
                return (
                  <button
                    key={option.key}
                    onClick={() => toggleLaw(option.key)}
                    style={{
                      border: active ? '1.5px solid #1a3557' : '1.5px solid #c7d2e3',
                      background: active ? '#1a3557' : '#fff',
                      color: active ? '#e8f0fb' : '#5a6478',
                      borderRadius: 3,
                      padding: '5px 11px',
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: 'pointer',
                      transition: 'all 0.12s',
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span style={labelStyle}>Сумма, {filters.currency}</span>
            <div className="flex gap-1 items-center">
              <input
                type="text"
                placeholder="от"
                value={filters.amountMin}
                onChange={(event) => onChange({ ...filters, amountMin: event.target.value.replace(/[^\d]/g, '') })}
                style={{ ...inputStyle, width: 90 }}
                inputMode="numeric"
              />
              <span style={{ color: '#a0aab8', fontSize: 12 }}>—</span>
              <input
                type="text"
                placeholder="до"
                value={filters.amountMax}
                onChange={(event) => onChange({ ...filters, amountMax: event.target.value.replace(/[^\d]/g, '') })}
                style={{ ...inputStyle, width: 90 }}
                inputMode="numeric"
              />
            </div>
          </div>

          <div>
            <span style={labelStyle}>Валюта</span>
            <select
              value={filters.currency}
              onChange={(event) => onChange({ ...filters, currency: event.target.value })}
              style={{ ...inputStyle, width: 'auto', paddingRight: 28, cursor: 'pointer' }}
            >
              {CURRENCY_OPTIONS.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span style={labelStyle}>Период публикации</span>
            <div className="flex gap-1 items-center">
              <input
                type="date"
                value={filters.dateFrom}
                onChange={(event) => onChange({ ...filters, dateFrom: event.target.value })}
                style={{ ...inputStyle, width: 130 }}
              />
              <span style={{ color: '#a0aab8', fontSize: 12 }}>—</span>
              <input
                type="date"
                value={filters.dateTo}
                onChange={(event) => onChange({ ...filters, dateTo: event.target.value })}
                style={{ ...inputStyle, width: 130 }}
              />
            </div>
          </div>

          <div>
            <span style={labelStyle}>Статус</span>
            <select
              value={filters.status}
              onChange={(event) => onChange({ ...filters, status: event.target.value })}
              style={{ ...inputStyle, width: 'auto', cursor: 'pointer' }}
            >
              {STATUS_OPTIONS.map((statusOption) => (
                <option key={statusOption.value} value={statusOption.value}>
                  {statusOption.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 ml-auto">
            {totalFound > 0 && (
              <span style={{ fontSize: 12, color: '#5a6478' }}>
                Найдено: <strong style={{ color: '#1a3557' }}>{totalFound.toLocaleString('ru-RU')}</strong>
              </span>
            )}
            {hasActiveFilters && (
              <button
                onClick={onReset}
                style={{
                  background: 'transparent',
                  border: '1.5px solid #c7d2e3',
                  borderRadius: 3,
                  padding: '5px 12px',
                  fontSize: 12,
                  color: '#5a6478',
                  cursor: 'pointer',
                }}
              >
                Сбросить
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
