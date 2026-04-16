export interface HistoryEntry {
  inn: string;
  timestamp: string;
  resultsCount: number;
  label?: string;
}

interface QueryHistoryProps {
  history: HistoryEntry[];
  onSelect: (inn: string) => void;
  onClear: () => void;
  currentInn: string;
}

export function QueryHistory({ history, onSelect, onClear, currentInn }: QueryHistoryProps) {
  if (history.length === 0) {
    return null;
  }

  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #dce3ef',
        borderRadius: 4,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 14px',
          background: '#f5f7fb',
          borderBottom: '1px solid #dce3ef',
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: '#5a6478',
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}
        >
          История запросов
        </span>
        <button
          onClick={onClear}
          style={{
            background: 'transparent',
            border: 'none',
            fontSize: 11,
            color: '#a0aab8',
            cursor: 'pointer',
            padding: '2px 0',
          }}
        >
          Очистить
        </button>
      </div>

      <div>
        {history.map((entry, index) => {
          const isCurrent = entry.inn === currentInn;
          return (
            <button
              key={`${entry.inn}-${index}`}
              onClick={() => onSelect(entry.inn)}
              style={{
                display: 'flex',
                width: '100%',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '9px 14px',
                background: isCurrent ? '#eff3fb' : 'transparent',
                border: 'none',
                borderBottom: index < history.length - 1 ? '1px solid #f0f2f7' : 'none',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background 0.1s',
              }}
              onMouseEnter={(event) => {
                if (!isCurrent) {
                  (event.currentTarget as HTMLButtonElement).style.background = '#f5f7fb';
                }
              }}
              onMouseLeave={(event) => {
                (event.currentTarget as HTMLButtonElement).style.background = isCurrent ? '#eff3fb' : 'transparent';
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <svg width="13" height="13" viewBox="0 0 13 13" fill="none" style={{ flexShrink: 0 }}>
                  <circle cx="6.5" cy="6.5" r="5.5" stroke="#a0aab8" strokeWidth="1.2" />
                  <path d="M6.5 3.5v3l2 1.5" stroke="#a0aab8" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
                <div>
                  <div
                    style={{
                      fontFamily: "'SF Mono', 'Fira Code', monospace",
                      fontSize: 13,
                      color: isCurrent ? '#1a3557' : '#1a1f2e',
                      fontWeight: isCurrent ? 600 : 400,
                      letterSpacing: '0.02em',
                    }}
                  >
                    {entry.inn}
                  </div>
                  {entry.label && <div style={{ fontSize: 11, color: '#8a94a8', marginTop: 1 }}>{entry.label}</div>}
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 8 }}>
                <div style={{ fontSize: 11, color: '#5a6478', fontVariantNumeric: 'tabular-nums' }}>{entry.resultsCount} зап.</div>
                <div style={{ fontSize: 10, color: '#a0aab8', marginTop: 1 }}>
                  {new Date(entry.timestamp).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
