import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { gbpAssetUrl } from '../utils/gbpHelpers';
import {
  apiFetch,
  downloadTokenPassPng,
  formatIstShort,
  formatTokenCode,
  type VerifyPassResult,
} from '../utils/officeApi';

export const VerifyTokenPage: React.FC<{
  token: string;
  onGoHome: () => void;
  onOpenRoute?: (route: string) => void;
}> = ({ token, onGoHome, onOpenRoute }) => {
  const [result, setResult] = useState<VerifyPassResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrUrl, setQrUrl] = useState('');
  const [msg, setMsg] = useState('');
  const lotusSrc = gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL);
  const verifyUrl = typeof window !== 'undefined' ? `${window.location.origin}/verify/${token}` : '';

  useEffect(() => {
    let active = true;
    const load = () => {
      apiFetch<VerifyPassResult>(`/api/verify/${encodeURIComponent(token)}`)
        .then((res) => {
          if (active) setResult(res);
        })
        .catch(() => {
          if (active) setResult({ valid: false });
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    setLoading(true);
    load();
    const id = window.setInterval(load, 20000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [token]);

  useEffect(() => {
    if (!result?.valid || !verifyUrl) return;
    let active = true;
    QRCode.toDataURL(verifyUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0b2239', light: '#ffffff' },
    })
      .then((u) => {
        if (active) setQrUrl(u);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [result?.valid, verifyUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setMsg('Verification link copied!');
      window.setTimeout(() => setMsg(''), 2000);
    } catch {
      setMsg(verifyUrl);
    }
  };

  const statusTone =
    result?.status === 'Cancelled'
      ? 'bad'
      : result?.status === 'In meeting' || result?.status === 'Called'
        ? 'warn'
        : 'ok';

  return (
    <div className="standalone-screen verify-screen">
      <header className="standalone-head">
        <button type="button" className="standalone-brand" onClick={onGoHome}>
          <img src={lotusSrc} alt="" />
          <span>GBP<i>007</i></span>
        </button>
        <div className="adm-actions">
          {onOpenRoute && (
            <button
              type="button"
              className="adm-btn ghost small"
              onClick={() => onOpenRoute('/darbar/display')}
            >
              Live Token Queue
            </button>
          )}
          <button type="button" className="adm-btn ghost small" onClick={onGoHome}>
            ← Website
          </button>
        </div>
      </header>

      <main className="verify-main">
        <div className="verify-card verify-card-wide">
          {loading ? (
            <p>Verifying pass...</p>
          ) : result?.valid && result.token != null ? (
            <>
              <div className={`verify-status ${statusTone}`}>
                {result.status === 'Cancelled'
                  ? 'CANCELLED PASS'
                  : result.status === 'Completed'
                    ? 'COMPLETED PASS'
                    : result.status === 'In meeting' || result.status === 'Called'
                      ? 'NOW SERVING'
                      : 'VERIFIED VALID PASS'}
              </div>
              <div className="verify-hero-row">
                <div>
                  <h1>Token #{result.token}</h1>
                  <div className="verify-token-code">
                    {result.tokenCode || formatTokenCode(result.token)} · {result.ref}
                  </div>
                </div>
                {qrUrl && (
                  <img
                    src={qrUrl}
                    alt={`QR Pass ${result.ref}`}
                    className="verify-qr-img"
                  />
                )}
              </div>

              {!['Cancelled', 'Completed', 'Absent'].includes(result.status || '') && (
                <div className="token-metrics-strip">
                  <div>
                    <span>Now Serving</span>
                    <strong>{result.nowServingToken ? `#${result.nowServingToken}` : '—'}</strong>
                  </div>
                  <div>
                    <span>Ahead of You</span>
                    <strong>{result.aheadCount ?? 0}</strong>
                  </div>
                  <div>
                    <span>Est. Wait</span>
                    <strong>
                      {(result.estimatedWaitMins ?? 0) === 0
                        ? 'Next / Now'
                        : `~${result.estimatedWaitMins} min`}
                    </strong>
                  </div>
                </div>
              )}

              <dl className="adm-dl">
                <dt>Status</dt>
                <dd><strong>{result.status}</strong></dd>
                {result.category && (
                  <>
                    <dt>Category</dt>
                    <dd>{result.category}</dd>
                  </>
                )}
                {result.sessionTitle && (
                  <>
                    <dt>Session</dt>
                    <dd>{result.sessionTitle}</dd>
                  </>
                )}
                {result.at && (
                  <>
                    <dt>Date & Time (IST)</dt>
                    <dd>{formatIstShort(result.at)}</dd>
                  </>
                )}
                {result.venue && (
                  <>
                    <dt>Venue</dt>
                    <dd>{result.venue}</dd>
                  </>
                )}
              </dl>

              {result.updates && result.updates.length > 0 && (
                <div className="timeline-block" style={{ textAlign: 'left' }}>
                  <h4>Pass Status Timeline</h4>
                  <ul className="office-timeline">
                    {result.updates.map((u, i) => (
                      <li key={`${u.at}-${i}`}>
                        <div className="timeline-status">{u.status}</div>
                        <div className="timeline-time">{formatIstShort(u.at)}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {msg && <div className="office-alert info" style={{ marginTop: 12 }}>{msg}</div>}

              <div className="office-actions-row no-print" style={{ justifyContent: 'center', marginTop: 14 }}>
                {qrUrl && (
                  <button
                    type="button"
                    className="office-btn primary small"
                    onClick={() =>
                      downloadTokenPassPng({
                        token: result.token!,
                        tokenCode: result.tokenCode,
                        ref: result.ref || '',
                        status: result.status || 'Booked',
                        category: result.category,
                        sessionTitle: result.sessionTitle,
                        at: result.at,
                        venue: result.venue,
                        verifyUrl,
                        qrDataUrl: qrUrl,
                      })
                    }
                  >
                    Download QR Pass (PNG)
                  </button>
                )}
                <button type="button" className="office-btn small" onClick={handleCopyLink}>
                  Copy Verify Link
                </button>
                <button type="button" className="office-btn small" onClick={() => window.print()}>
                  Print Pass
                </button>
              </div>

              <p className="verify-privacy">
                For privacy protection, citizen contact details and attachments are never shown
                on public verification links.
              </p>
            </>
          ) : (
            <>
              <div className="verify-status bad">INVALID OR EXPIRED</div>
              <h1>Pass Not Found</h1>
              <p className="verify-privacy">
                This verification link does not match an active Janata Darbar appointment pass.
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
