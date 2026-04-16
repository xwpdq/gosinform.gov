export function Header() {
  return (
    <header style={{ background: '#1a3557' }}>
      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center h-13">
          <div className="flex items-center gap-3">
            <div
              style={{
                width: 30,
                height: 30,
                background: '#2c5f9e',
                border: '1.5px solid #3a78c3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 4,
                flexShrink: 0,
              }}
            >
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                <rect x="2" y="3" width="14" height="1.5" rx="0.5" fill="#a8c8f0" />
                <rect x="2" y="6.5" width="10" height="1.5" rx="0.5" fill="#a8c8f0" />
                <rect x="2" y="10" width="12" height="1.5" rx="0.5" fill="#a8c8f0" />
                <rect x="2" y="13.5" width="7" height="1.5" rx="0.5" fill="#a8c8f0" />
              </svg>
            </div>
            <span style={{ color: '#e8f0fb', fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em' }}>
              ГосЗакупки
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
