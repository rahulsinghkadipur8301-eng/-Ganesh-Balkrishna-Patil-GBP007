import React, { useEffect, useState } from 'react';
import { gbpAssetUrl } from '../utils/gbpHelpers';
import { apiFetch, formatIstShort } from '../utils/officeApi';

interface VerifyResult {
  valid: boolean;
  ref?: string;
  token?: number;
  status?: string;
  sessionTitle?: string;
  at?: string;
  venue?: string;
}

export const VerifyTokenPage: React.FC<{ token: string; onGoHome: () => void }> = ({
  token,
  onGoHome,
}) => {
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [loading, setLoading] = useState(true);
  const lotusSrc = gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<VerifyResult>(`/api/verify/${encodeURIComponent(token)}`)
      .then((res) => {
        if (active) setResult(res);
      })
      .catch(() => {
        if (active) setResult({ valid: false });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="standalone-screen verify-screen">
      <header className="standalone-head">
        <button type="button" className="standalone-brand" onClick={onGoHome}>
          <img src={lotusSrc} alt="" />
          <span>GBP<i>007</i></span>
        </button>
        <button type="button" className="adm-btn ghost" onClick={onGoHome}>
          ← Website
        </button>
      </header>

      <main className="verify-main">
        <div className="verify-card">
          {loading ? (
            <p>Verifying pass...</p>
          ) : result?.valid ? (
            <>
              <div className="verify-status ok">VALID PASS</div>
              <h1>Token #{result.token}</h1>
              <dl className="adm-dl">
                <dt>Reference ID</dt>
                <dd>{result.ref}</dd>
                <dt>Status</dt>
                <dd>{result.status}</dd>
                {result.sessionTitle && (
                  <>
                    <dt>Session</dt>
                    <dd>{result.sessionTitle}</dd>
                  </>
                )}
                {result.at && (
                  <>
                    <dt>Date & Time</dt>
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
