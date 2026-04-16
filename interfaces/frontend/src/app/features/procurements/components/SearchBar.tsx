import { useEffect, useState } from 'react';

interface SearchBarProps {
  onSearch: (inn: string) => void;
  isLoading: boolean;
  currentInn: string;
}

export function SearchBar({ onSearch, isLoading, currentInn }: SearchBarProps) {
  const [value, setValue] = useState(currentInn);
  const [error, setError] = useState('');

  useEffect(() => {
    setValue(currentInn);
  }, [currentInn]);

  const validate = (v: string) => {
    const digits = v.replace(/\D/g, '');
    if (digits.length === 0) {
      return 'Введите ИНН';
    }
    if (digits.length !== 10 && digits.length !== 12) {
      return 'ИНН должен содержать 10 или 12 цифр';
    }
    return '';
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const validationError = validate(value);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    onSearch(value.replace(/\D/g, ''));
  };

  const handleChange = (nextValue: string) => {
    const filtered = nextValue.replace(/[^\d]/g, '').slice(0, 12);
    setValue(filtered);
    if (error) {
      setError('');
    }
  };

  return (
    <div
      style={{
        background: '#fff',
        borderBottom: '1px solid #dce3ef',
        padding: '20px 0',
      }}
    >
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8">
        <form onSubmit={handleSubmit}>
          <label
            style={{
              display: 'block',
              fontSize: 11,
              fontWeight: 500,
              color: '#5a6478',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              marginBottom: 7,
            }}
          >
            Поиск по ИНН контрагента
          </label>
          <div className="flex gap-2 flex-col sm:flex-row">
            <div className="flex-1 relative">
              <input
                type="text"
                value={value}
                onChange={(event) => handleChange(event.target.value)}
                placeholder="Введите ИНН (10 или 12 цифр)"
                style={{
                  width: '100%',
                  border: error ? '1.5px solid #c0392b' : '1.5px solid #c7d2e3',
                  borderRadius: 4,
                  padding: '9px 14px',
                  fontSize: 15,
                  color: '#1a1f2e',
                  background: '#fafbfd',
                  outline: 'none',
                  fontFamily: "'SF Mono', 'Fira Code', 'Courier New', monospace",
                  letterSpacing: '0.04em',
                  boxSizing: 'border-box',
                }}
                onFocus={(event) => {
                  event.target.style.borderColor = '#2c5f9e';
                  event.target.style.background = '#fff';
                }}
                onBlur={(event) => {
                  event.target.style.borderColor = error ? '#c0392b' : '#c7d2e3';
                  event.target.style.background = '#fafbfd';
                }}
                inputMode="numeric"
                maxLength={12}
                autoComplete="off"
              />
              {value.length > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    right: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: 11,
                    color: value.length === 10 || value.length === 12 ? '#4caf88' : '#a0aab8',
                  }}
                >
                  {value.length}/12
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={isLoading}
              style={{
                background: isLoading ? '#5a8abf' : '#1a3557',
                color: '#e8f0fb',
                border: 'none',
                borderRadius: 4,
                padding: '9px 24px',
                fontSize: 14,
                fontWeight: 500,
                cursor: isLoading ? 'not-allowed' : 'pointer',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                transition: 'background 0.15s',
                minWidth: 120,
                justifyContent: 'center',
              }}
              onMouseEnter={(event) => {
                if (!isLoading) {
                  (event.target as HTMLButtonElement).style.background = '#243f6a';
                }
              }}
              onMouseLeave={(event) => {
                if (!isLoading) {
                  (event.target as HTMLButtonElement).style.background = '#1a3557';
                }
              }}
            >
              {isLoading ? (
                <>
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
                    <circle cx="7" cy="7" r="5.5" stroke="rgba(232,240,251,0.3)" strokeWidth="2" />
                    <path d="M7 1.5a5.5 5.5 0 0 1 5.5 5.5" stroke="#e8f0fb" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                  Поиск…
                </>
              ) : (
                <>
                  <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                    <circle cx="6.5" cy="6.5" r="4.5" stroke="#e8f0fb" strokeWidth="1.5" />
                    <path d="M10.5 10.5L13 13" stroke="#e8f0fb" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                  Найти
                </>
              )}
            </button>
          </div>
          {error && <p style={{ marginTop: 5, fontSize: 12, color: '#c0392b' }}>{error}</p>}
        </form>
      </div>
      <style>{'@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }'}</style>
    </div>
  );
}
