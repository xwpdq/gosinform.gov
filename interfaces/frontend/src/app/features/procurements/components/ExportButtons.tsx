import { useState } from 'react';
import type { CSSProperties } from 'react';

import { downloadExport } from '../api';
import type { TableFilters } from '../types';

interface ExportButtonsProps {
  searchKey: string | null;
  filters: TableFilters;
  rowsCount: number;
}

export function ExportButtons({ searchKey, filters, rowsCount }: ExportButtonsProps) {
  const [exporting, setExporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const disabled = !searchKey || rowsCount === 0;

  const handleExport = async (format: 'csv' | 'json' | 'xlsx') => {
    if (!searchKey || disabled) {
      return;
    }

    setError(null);
    setExporting(format);
    try {
      await downloadExport(searchKey, format, filters);
    } catch (exportError) {
      const message = exportError instanceof Error ? exportError.message : 'Неизвестная ошибка';
      setError(`Экспорт не выполнен: ${message}`);
    } finally {
      setExporting(null);
    }
  };

  const buttonStyle = (fmt: string): CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    border: '1.5px solid #c7d2e3',
    borderRadius: 3,
    padding: '6px 13px',
    fontSize: 12,
    fontWeight: 500,
    background: exporting === fmt ? '#f0f4fa' : '#fff',
    color: disabled ? '#c7d2e3' : exporting === fmt ? '#1a3557' : '#5a6478',
    cursor: disabled ? 'not-allowed' : 'pointer',
    transition: 'all 0.12s',
    opacity: disabled ? 0.5 : 1,
  });

  const CSVIcon = () => (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
      <rect x="1.5" y="1.5" width="10" height="10" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <path d="M1.5 5h10M5 1.5v10" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );

  const JSONIcon = () => (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
      <path d="M4 2C3 2 2.5 2.5 2.5 3v2c0 .8-.5 1-.5 1s.5.2.5 1v2c0 .5.5 1 1.5 1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M9 2c1 0 1.5.5 1.5 1v2c0 .8.5 1 .5 1s-.5.2-.5 1v2c0 .5-.5 1-1.5 1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );

  const XLSXIcon = () => (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
      <rect x="1.5" y="1.5" width="10" height="10" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <path d="M4 4l5 5M9 4l-5 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 11, color: '#8a94a8', marginRight: 2, whiteSpace: 'nowrap' }}>Экспорт:</span>
      {(['csv', 'json', 'xlsx'] as const).map((fmt) => (
        <button
          key={fmt}
          onClick={() => void handleExport(fmt)}
          disabled={disabled}
          style={buttonStyle(fmt)}
          onMouseEnter={(event) => {
            if (!disabled) {
              (event.currentTarget as HTMLButtonElement).style.borderColor = '#1a3557';
            }
          }}
          onMouseLeave={(event) => {
            (event.currentTarget as HTMLButtonElement).style.borderColor = '#c7d2e3';
          }}
        >
          {fmt === 'csv' && <CSVIcon />}
          {fmt === 'json' && <JSONIcon />}
          {fmt === 'xlsx' && <XLSXIcon />}
          {exporting === fmt ? 'Экспорт…' : fmt.toUpperCase()}
        </button>
      ))}
      {rowsCount > 0 && <span style={{ fontSize: 11, color: '#a0aab8', marginLeft: 4 }}>({rowsCount} записей)</span>}
      {error && <span style={{ fontSize: 11, color: '#b43131' }}>{error}</span>}
    </div>
  );
}
