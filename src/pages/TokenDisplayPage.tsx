import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { gbpAssetUrl } from '../utils/gbpHelpers';
import {
  apiFetch,
  downloadTokenPassPng,
  formatIstShort,
  formatTokenCode,
  type DisplayPayload,
  type PublicTokenEntry,
  type TokenSearchResponse,
} from '../utils/officeApi';

interface TokenDisplayPageProps {
  onGoHome: () => void;
  onOpenRoute?: (route: string) => void;
}

export const TokenDisplayPage: React.FC<TokenDisplayPageProps> = ({
  onGoHome,
  onOpenRoute,
}) => {
  const [data, setData] = useState<DisplayPayload | null>(null);
  const [searchData, setSearchData] = useState<TokenSearchResponse | null>(null);
  const [query, setQuery] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('q') || '';
  });
  const [sessionFilter, setSessionFilter] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'waiting' | 'completed'>('all');
  const [selectedToken, setSelectedToken] = useState<PublicTokenEntry | null>(null);
  const [modalQr, setModalQr] = useState('');
  const [copiedMsg, setCopiedMsg] = useState('');
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const lotusSrc = gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL);

  const loadDisplay = useCallback(async () => {
    try {
      const res = await apiFetch<DisplayPayload>('/api/display');
      setData(res);
      setError('');
      setUpdatedAt(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
    } catch {
      setError('Unable to refresh live token display.');
    }
  }, []);

  const loadSearch = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (sessionFilter) params.set('sessionId', String(sessionFilter));
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const res = await apiFetch<TokenSearchResponse>(`/api/tokens/search?${params.toString()}`);
      setSearchData(res);
    } catch {
      // Keep previous list if transient refresh fails
    }
  }, [query, sessionFilter, statusFilter]);

  useEffect(() => {
    loadDisplay();
    const id = window.setInterval(() => {
      loadDisplay();
    }, 10000);
    return () => window.clearInterval(id);
  }, [loadDisplay, refreshTick]);

  useEffect(() => {
    const timer = window.setTimeout(loadSearch, 160);
    return () => window.clearTimeout(timer);
  }, [loadSearch, refreshTick]);

  useEffect(() => {
    if (!selectedToken) {
      setModalQr('');
      return;
    }
    let active = true;
    const verifyUrl = `${window.location.origin}/verify/${selectedToken.verifyToken}`;
    QRCode.toDataURL(verifyUrl, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0b2239', light: '#ffffff' },
    })
      .then((u) => {
        if (active) setModalQr(u);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedToken]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleCopyLink = async (verifyToken: string) => {
    const url = `${window.location.origin}/verify/${verifyToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedMsg('Verification link copied!');
      window.setTimeout(() => setCopiedMsg(''), 2200);
    } catch {
      setCopiedMsg(url);
    }
  };

  return (
    <div className="standalone-screen display-screen">
      <header className="standalone-head">
        <button type="button" className="standalone-brand" onClick={onGoHome}>
          <img src={lotusSrc} alt="" />
          <span>GBP<i>007</i></span>
        </button>
        <div className="standalone-meta">
          <span>Janata Darbar · Live Token Screen & Search</span>
          {updatedAt && <span className="standalone-pill">Updated {updatedAt}</span>}
        </div>
        <div className="adm-actions">
          <button
            type="button"
            className="adm-btn ghost small"
            onClick={() => setRefreshTick((n) => n + 1)}
          >
            ↻ Refresh
          </button>
          <button
            type="button"
            className="adm-btn ghost small"
            onClick={toggleFullscreen}
          >
            ⛶ Fullscreen
          </button>
          <button type="button" className="adm-btn ghost small" onClick={onGoHome}>
            ← Website
          </button>
        </div>
      </header>

      <main className="display-main">
        {error && <div className="adm-alert error">{error}</div>}

        {!data?.session ? (
          <div className="display-empty">
            <h1>No Active Janata Darbar Session</h1>
            <p>
              When the constituency office opens a scheduled Janata Darbar session, the
              active token number, next waiting token, and queue count will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="display-session-info">
              <span className="adm-badge open">{data.session.state}</span>
              <h1>{data.session.title}</h1>
              <p>
                {formatIstShort(data.session.at)} · {data.session.venue}
              </p>
            </div>

            <div className="display-grid four">
              <div className="display-card primary">
                <span className="display-label">NOW SERVING</span>
                <strong className="display-number">
                  {data.currentToken != null ? `#${data.currentToken}` : '—'}
                </strong>
                <span className="display-sub">
                  {data.currentTokenCode
                    ? `${data.currentTokenCode} · ${data.currentStatus || 'Active'}`
                    : data.currentStatus || 'Waiting to call'}
                </span>
              </div>

              <div className="display-card">
                <span className="display-label">NEXT TOKEN</span>
                <strong className="display-number small">
                  {data.nextToken != null ? `#${data.nextToken}` : '—'}
                </strong>
                {data.nextTokenCode && <span className="display-sub">{data.nextTokenCode}</span>}
              </div>

              <div className="display-card">
                <span className="display-label">WAITING</span>
                <strong className="display-number small">{data.waitingCount}</strong>
                <span className="display-sub">~{data.avgWaitMins ?? 8} min/token</span>
              </div>

              <div className="display-card">
                <span className="display-label">COMPLETED</span>
                <strong className="display-number small">{data.completedCount ?? 0}</strong>
                <span className="display-sub">{data.totalBooked ?? 0} booked</span>
              </div>
            </div>

            {data.upcomingTokens && data.upcomingTokens.length > 0 && (
              <div className="display-upcoming">
                <div className="display-upcoming-label">UPCOMING IN QUEUE</div>
                <div className="display-upcoming-row">
                  {data.upcomingTokens.map((t) => (
                    <button
                      key={t.ref}
                      type="button"
                      className="display-queue-pill"
                      onClick={() => {
                        const found = searchData?.tokens.find((x) => x.ref === t.ref);
                        if (found) setSelectedToken(found);
                      }}
                    >
                      <strong>#{t.token}</strong>
                      <span>{t.tokenCode}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {data.session.instructions && (
              <div className="display-note">{data.session.instructions}</div>
            )}
          </>
        )}

        {/* Searchable Token Directory Section */}
        <section className="display-search-section" aria-label="Search tokens">
          <div className="display-search-head">
            <div>
              <h2>Search Token & QR Pass Directory</h2>
              <p>
                Find any token by number (<code>#1</code>, <code>JD-001</code>), Reference ID,
                or category to view live position and scannable QR verification pass.
              </p>
            </div>
            <span className="standalone-pill">
              {searchData?.totalMatches ?? 0} token{(searchData?.totalMatches ?? 0) === 1 ? '' : 's'}
            </span>
          </div>

          <div className="display-search-controls">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search #1, JD-001, GBP-JD-..., or category..."
              aria-label="Search token directory"
            />
            <select
              value={sessionFilter}
              onChange={(e) => setSessionFilter(Number(e.target.value))}
              aria-label="Filter by session"
            >
              <option value={0}>All Sessions</option>
              {(searchData?.sessions || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
            <div className="display-filter-group">
              {(['all', 'active', 'waiting', 'completed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`display-filter-btn${statusFilter === st ? ' active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'all'
                    ? 'All'
                    : st === 'active'
                      ? 'Active'
                      : st === 'waiting'
                        ? 'Waiting'
                        : 'Done'}
                </button>
              ))}
            </div>
          </div>

          {(searchData?.tokens || []).length === 0 ? (
            <div className="display-search-empty">
              {query.trim()
                ? 'No tokens match your search. Try another token number or clear filters.'
                : 'No tokens have been issued yet. Citizens can book online from the homepage to get an instant token number & QR pass.'}
            </div>
          ) : (
            <div className="display-token-grid">
              {(searchData?.tokens || []).map((item) => (
                <div key={item.ref} className="display-token-tile">
                  <div className="display-tile-top">
                    <div>
                      <strong className="display-tile-num">#{item.token}</strong>
                      <span className="display-tile-code">{item.tokenCode}</span>
                    </div>
                    <span
                      className={`adm-badge${
                        item.status === 'In meeting' || item.status === 'Called'
                          ? ' open'
                          : ''
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <div className="display-tile-ref">{item.ref}</div>
                  <div className="display-tile-meta">{item.category}</div>
                  <div className="display-tile-meta">{formatIstShort(item.at)}</div>
                  {item.status !== 'Completed' && item.status !== 'Cancelled' && (
                    <div className="display-tile-wait">
                      {item.aheadCount === 0
                        ? 'Up next / Now serving'
                        : `${item.aheadCount} ahead · ~${item.estimatedWaitMins} min wait`}
                    </div>
                  )}
                  <div className="display-tile-actions">
                    <button
                      type="button"
                      className="adm-btn primary small"
                      onClick={() => setSelectedToken(item)}
                    >
                      QR Pass
                    </button>
                    {onOpenRoute && (
                      <button
                        type="button"
                        className="adm-btn ghost small"
                        onClick={() => onOpenRoute(`/verify/${item.verifyToken}`)}
                      >
                        Verify ↗
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {selectedToken && (
        <div
          className="office-modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedToken(null);
          }}
        >
          <div className="office-modal" role="dialog" aria-modal="true" style={{ maxWidth: 460 }}>
            <div className="office-modal-head">
              <h2>
                Token #{selectedToken.token} ({selectedToken.tokenCode || formatTokenCode(selectedToken.token)})
              </h2>
              <button
                type="button"
                className="office-modal-close"
                aria-label="Close"
                onClick={() => setSelectedToken(null)}
              >
                ×
              </button>
            </div>
            <div className="office-modal-body" style={{ textAlign: 'center' }}>
              <div className="receipt-ref" style={{ marginBottom: 6 }}>
                {selectedToken.ref}
              </div>
              <div style={{ marginBottom: 12, color: '#4f6478', fontSize: 14 }}>
                {selectedToken.status} · {selectedToken.category}
              </div>
              {modalQr && (
                <img
                  src={modalQr}
                  alt={`QR Pass ${selectedToken.ref}`}
                  style={{
                    width: 220,
                    height: 220,
                    margin: '0 auto 12px',
                    borderRadius: 12,
                    border: '1px solid #d9cbb6',
                    background: '#fff',
                  }}
                />
              )}
              {copiedMsg && <div className="office-alert info">{copiedMsg}</div>}
              <div className="office-actions-row" style={{ justifyContent: 'center' }}>
                {modalQr && (
                  <button
                    type="button"
                    className="office-btn primary small"
                    onClick={() =>
                      downloadTokenPassPng({
                        token: selectedToken.token,
                        tokenCode: selectedToken.tokenCode,
                        ref: selectedToken.ref,
                        status: selectedToken.status,
                        category: selectedToken.category,
                        sessionTitle: selectedToken.sessionTitle,
                        at: selectedToken.at,
                        venue: selectedToken.venue,
                        verifyUrl: `${window.location.origin}/verify/${selectedToken.verifyToken}`,
                        qrDataUrl: modalQr,
                      })
                    }
                  >
                    Download PNG Pass
                  </button>
                )}
                <button
                  type="button"
                  className="office-btn small"
                  onClick={() => handleCopyLink(selectedToken.verifyToken)}
                >
                  Copy Verify Link
                </button>
                {onOpenRoute && (
                  <button
                    type="button"
                    className="office-btn small"
                    onClick={() => {
                      const vt = selectedToken.verifyToken;
                      setSelectedToken(null);
                      onOpenRoute(`/verify/${vt}`);
                    }}
                  >
                    Open Full Verify ↗
                  </button>
                )}
              </div>
              <p className="receipt-note" style={{ marginTop: 12 }}>
                Zero personal contact details are exposed on public token cards or QR links.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
