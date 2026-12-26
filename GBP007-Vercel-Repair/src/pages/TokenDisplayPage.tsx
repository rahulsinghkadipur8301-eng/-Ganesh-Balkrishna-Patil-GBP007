import React, { useEffect, useState } from 'react';
import { gbpAssetUrl } from '../utils/gbpHelpers';
import { apiFetch, formatIstShort } from '../utils/officeApi';

interface DisplayPayload {
  session: {
    title: string;
    at: string;
    endAt: string;
    venue: string;
    instructions: string;
    state: string;
  } | null;
  currentToken: number | null;
  currentStatus?: string | null;
  nextToken: number | null;
  waitingCount: number;
}

export const TokenDisplayPage: React.FC<{ onGoHome: () => void }> = ({ onGoHome }) => {
  const [data, setData] = useState<DisplayPayload | null>(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  const lotusSrc = gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await apiFetch<DisplayPayload>('/api/display');
        if (!active) return;
        setData(res);
        setError('');
        setUpdatedAt(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
      } catch {
        if (active) setError('Unable to refresh live token display.');
      }
    };
    load();
    const id = window.setInterval(load, 15000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  return (
    <div className="standalone-screen display-screen">
      <header className="standalone-head">
        <button type="button" className="standalone-brand" onClick={onGoHome}>
          <img src={lotusSrc} alt="" />
          <span>GBP<i>007</i></span>
        </button>
        <div className="standalone-meta">
          <span>Janata Darbar · Live Token Screen</span>
          {updatedAt && <span className="standalone-pill">Updated {updatedAt}</span>}
        </div>
        <button type="button" className="adm-btn ghost" onClick={onGoHome}>
          ← Back to Website
        </button>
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

            <div className="display-grid">
              <div className="display-card primary">
                <span className="display-label">NOW SERVING</span>
                <strong className="display-number">
                  {data.currentToken != null ? `#${data.currentToken}` : '—'}
                </strong>
                <span className="display-sub">{data.currentStatus || 'Waiting to call'}</span>
              </div>

              <div className="display-card">
                <span className="display-label">NEXT TOKEN</span>
                <strong className="display-number small">
                  {data.nextToken != null ? `#${data.nextToken}` : '—'}
                </strong>
              </div>

              <div className="display-card">
                <span className="display-label">WAITING</span>
                <strong className="display-number small">{data.waitingCount}</strong>
              </div>
            </div>

            {data.session.instructions && (
              <div className="display-note">{data.session.instructions}</div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
