import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  APPOINTMENT_STATUS_LABELS,
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUS_LABELS,
  LANG_CODES,
  SESSION_STATE_LABELS,
  type LangIndex,
} from '../data/gbpContent';
import { gbpAssetUrl, translate } from '../utils/gbpHelpers';
import {
  apiFetch,
  apiUrl,
  downloadCalendarIcs,
  encodeUploadFile,
  formatIstDateTime,
  loadSavedRefs,
  makeIdempotencyKey,
  saveRefLocally,
  type CitizenAppointment,
  type CitizenComplaint,
  type DarbarSessionPublic,
  type EncodedUpload,
  type PublicSettings,
  type SavedRefEntry,
  type TrackedRecord,
} from '../utils/officeApi';

export type CitizenModalMode = null | 'book' | 'complaint' | 'track' | 'privacy';

interface CitizenModalsProps {
  mode: CitizenModalMode;
  lang: LangIndex;
  scheduleError?: boolean;
  sessions: DarbarSessionPublic[];
  registrationEnabled: boolean;
  otpConfigured: boolean;
  settings: PublicSettings | null;
  onClose: () => void;
  onRefreshSchedule: () => void;
}

const getSessionStateLabel = (state: string, lang: LangIndex) => {
  const mapKey = state === 'Open' ? 'published' : state.toLowerCase();
  return translate(SESSION_STATE_LABELS[mapKey] || state, lang);
};

const getApptStatusLabel = (status: string, lang: LangIndex) =>
  translate(APPOINTMENT_STATUS_LABELS[status] || status, lang);

const getCmpStatusLabel = (status: string, lang: LangIndex) =>
  translate(COMPLAINT_STATUS_LABELS[status] || status, lang);

export const CitizenModals: React.FC<CitizenModalsProps> = ({
  mode,
  lang,
  scheduleError,
  sessions,
  registrationEnabled,
  otpConfigured,
  settings,
  onClose,
  onRefreshSchedule,
}) => {
  useEffect(() => {
    if (!mode) return;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mode, onClose]);

  if (!mode) return null;

  const title =
    mode === 'book'
      ? translate('जनता दरबार भेट नोंदणी|जनता दरबार भेंट पंजीकरण|Book Janata Darbar Appointment', lang)
      : mode === 'complaint'
        ? translate('नागरी तक्रार नोंदवा|नागरिक शिकायत दर्ज करें|Register Civic Complaint', lang)
        : mode === 'track'
          ? translate('अर्जाची स्थिती व माझ्या नोंदी|आवेदन स्थिति और मेरे पंजीकरण|Track & My Registrations', lang)
          : translate('गोपनीयता सूचना|गोपनीयता सूचना|Privacy Notice', lang);

  return (
    <div
      className="office-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="office-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="office-modal-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="office-modal-close"
            aria-label={translate('बंद करा|बंद करें|Close', lang)}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="office-modal-body">
          {mode === 'book' && (
            <BookingFlow
              lang={lang}
              sessions={sessions} scheduleError={scheduleError}
              registrationEnabled={registrationEnabled}
              otpConfigured={otpConfigured}
              onClose={onClose}
              onRefreshSchedule={onRefreshSchedule}
            />
          )}
          {mode === 'complaint' && (
            <ComplaintFlow
              lang={lang}
              otpConfigured={otpConfigured}
              onClose={onClose}
            />
          )}
          {mode === 'track' && (
            <TrackFlow lang={lang} onRefreshSchedule={onRefreshSchedule} />
          )}
          {mode === 'privacy' && (
            <PrivacyNotice lang={lang} settings={settings} />
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------------- Appointment QR Receipt ---------------- */

const AppointmentReceipt: React.FC<{
  appt: CitizenAppointment;
  lang: LangIndex;
  phone?: string;
  onCancelled?: (next: CitizenAppointment) => void;
  onDone: () => void;
}> = ({ appt, lang, phone, onCancelled, onDone }) => {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const lotusSrc = gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL);
  const verifyUrl = `${window.location.origin}/verify/${appt.verifyToken}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verifyUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0b2239', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [verifyUrl]);

  const handleShare = async () => {
    const shareText = `GBP007 Janata Darbar\nRef: ${appt.ref}\nToken: #${appt.token}\nStatus: ${appt.status}\nVerify: ${verifyUrl}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `GBP007 ${appt.ref}`, text: shareText });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareText);
        setMsg(translate('माहिती कॉपी केली.|जानकारी कॉपी हो गई।|Receipt details copied.', lang));
      }
    } catch {
      // User dismissed share sheet
    }
  };

  const handleCancel = async () => {
    if (!phone) return;
    setBusy(true);
    setMsg('');
    try {
      const updated = await apiFetch<CitizenAppointment>('/api/appointments/cancel', {
        method: 'POST',
        body: JSON.stringify({ ref: appt.ref, phone }),
      });
      setConfirmCancel(false);
      onCancelled?.(updated);
      setMsg(translate('भेट रद्द करण्यात आली आहे.|भेंट रद्द कर दी गई है।|Appointment cancelled.', lang));
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to cancel.');
    } finally {
      setBusy(false);
    }
  };

  const canCancel =
    Boolean(phone) &&
    appt.status !== 'Cancelled' &&
    appt.status !== 'Completed' &&
    (!appt.endAt || Date.parse(appt.endAt || appt.at) > Date.now());

  return (
    <div className="receipt-wrap">
      <div className="receipt-card" id="printable-receipt">
        <div className="receipt-brand">
          <img src={lotusSrc} alt="" />
          <span>GBP<b>007</b></span>
          <span className="receipt-badge">{getApptStatusLabel(appt.status, lang)}</span>
        </div>
        <h3>
          {translate('जनता दरबार भेट पावती|जनता दरबार भेंट रसीद|Janata Darbar Appointment Pass', lang)}
        </h3>

        <div className="receipt-grid">
          <div className="receipt-token-box">
            <span className="receipt-label">
              {translate('टोकन क्र.|टोकन सं.|Token No.', lang)}
            </span>
            <strong className="receipt-token">#{appt.token}</strong>
          </div>
          <div>
            <span className="receipt-label">
              {translate('संदर्भ क्रमांक|संदर्भ संख्या|Reference ID', lang)}
            </span>
            <strong className="receipt-ref">{appt.ref}</strong>
          </div>
        </div>

        <dl className="receipt-details">
          {appt.at && (
            <>
              <dt>{translate('दिनांक व वेळ|तिथि व समय|Date & Time (IST)', lang)}</dt>
              <dd>{formatIstDateTime(appt.at, lang)}</dd>
            </>
          )}
          {appt.venue && (
            <>
              <dt>{translate('ठिकाण|स्थान|Venue', lang)}</dt>
              <dd>
                {appt.venue}
                {appt.address ? ` — ${appt.address}` : ''}
              </dd>
            </>
          )}
          <dt>{translate('विषय|विषय|Category', lang)}</dt>
          <dd>{appt.category}</dd>
        </dl>

        {qrUrl && (
          <div className="receipt-qr">
            <img src={qrUrl} alt={`Verification QR for ${appt.ref}`} />
            <p>
              {translate(
                'कार्यालयात तपासणीसाठी हा QR कोड दाखवा.|कार्यालय में सत्यापन के लिए यह QR कोड दिखाएँ।|Show this QR code at the desk for quick verification.',
                lang,
              )}
            </p>
          </div>
        )}

        <p className="receipt-note">
          {translate(
            'कृपया संदर्भ क्रमांक आणि नोंदणीकृत मोबाईल क्रमांक जतन करून ठेवा.|कृपया संदर्भ संख्या और पंजीकृत मोबाइल नंबर सहेज कर रखें।|Save your Reference ID and registered mobile number to track or cancel this booking.',
            lang,
          )}
        </p>
      </div>

      {msg && <div className="office-alert info">{msg}</div>}

      <div className="office-actions-row no-print">
        <button type="button" className="office-btn primary" onClick={() => window.print()}>
          {translate('प्रिंट / PDF जतन करा|प्रिंट / PDF सहेजें|Print / Save PDF', lang)}
        </button>
        {appt.at && (
          <button
            type="button"
            className="office-btn"
            onClick={() => downloadCalendarIcs(appt)}
          >
            {translate('कॅलेंडरमध्ये जोडा (.ics)|कैलेंडर में जोड़ें (.ics)|Add to Calendar', lang)}
          </button>
        )}
        <button type="button" className="office-btn" onClick={handleShare}>
          {translate('शेअर करा|साझा करें|Share', lang)}
        </button>
        {canCancel && !confirmCancel && (
          <button
            type="button"
            className="office-btn danger"
            onClick={() => setConfirmCancel(true)}
          >
            {translate('भेट रद्द करा|भेंट रद्द करें|Cancel Booking', lang)}
          </button>
        )}
      </div>

      {confirmCancel && (
        <div className="office-alert warn no-print">
          <p>
            {translate(
              'तुम्हाला खरोखर ही भेट रद्द करायची आहे का?|क्या आप वाकई यह भेंट रद्द करना चाहते हैं?|Are you sure you want to cancel this appointment?',
              lang,
            )}
          </p>
          <div className="office-actions-row">
            <button
              type="button"
              className="office-btn danger"
              disabled={busy}
              onClick={handleCancel}
            >
              {busy
                ? '...'
                : translate('होय, रद्द करा|हाँ, रद्द करें|Yes, Cancel', lang)}
            </button>
            <button
              type="button"
              className="office-btn"
              onClick={() => setConfirmCancel(false)}
            >
              {translate('नाही|नहीं|Keep Booking', lang)}
            </button>
          </div>
        </div>
      )}

      <div className="office-actions-row no-print" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="office-btn" onClick={onDone}>
          {translate('मुख्यपृष्ठावर परत जा|होम पर लौटें|Done', lang)}
        </button>
      </div>
    </div>
  );
};

/* ---------------- 4-Step Appointment Booking ---------------- */

const BookingFlow: React.FC<{
  lang: LangIndex;
  scheduleError?: boolean;
  sessions: DarbarSessionPublic[];
  registrationEnabled: boolean;
  otpConfigured: boolean;
  onClose: () => void;
  onRefreshSchedule: () => void;
}> = ({ lang, sessions, scheduleError, registrationEnabled, otpConfigured, onClose, onRefreshSchedule }) => {
  const openSessions = sessions.filter((s) => s.state === 'Open' && s.available > 0);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [sessionId, setSessionId] = useState<number>(openSessions[0]?.id ?? 0);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [area, setArea] = useState('');
  const [ward, setWard] = useState('18');
  const [category, setCategory] = useState(COMPLAINT_CATEGORIES[0].value);
  const [subject, setSubject] = useState('');
  const [issue, setIssue] = useState('');
  const [attachment, setAttachment] = useState<EncodedUpload | null>(null);
  const [consent, setConsent] = useState(false);
  const [notifyConsent, setNotifyConsent] = useState(false);
  const [idemKey] = useState(() => makeIdempotencyKey());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<CitizenAppointment | null>(null);

  const selectedSession = sessions.find((s) => s.id === sessionId) ?? null;

  if (!registrationEnabled) {
    return (
      <div className="office-empty">
        <p>
          {translate(
            'जनता दरबार नोंदणी सध्या तात्पुरती बंद आहे. कृपया नंतर पुन्हा तपासा.|जनता दरबार पंजीकरण अभी अस्थायी रूप से बंद है। कृपया बाद में देखें।|Janata Darbar online booking is currently paused. Please check back later.',
            lang,
          )}
        </p>
      </div>
    );
  }

  if (receipt) {
    return (
      <AppointmentReceipt
        appt={receipt}
        lang={lang}
        phone={phone}
        onCancelled={(updated) => {
          setReceipt(updated);
          onRefreshSchedule();
        }}
        onDone={onClose}
      />
    );
  }

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const enc = await encodeUploadFile(file);
      setAttachment(enc);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid file');
    }
    e.target.value = '';
  };

  const validateStep2 = () => {
    if (name.trim().length < 2) {
      setError(translate('कृपया पूर्ण नाव प्रविष्ट करा.|कृपया पूरा नाम दर्ज करें।|Enter your full name.', lang));
      return false;
    }
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError(translate('वैध १०-अंकी मोबाईल क्रमांक टाका.|वैध 10-अंकीय मोबाइल नंबर दर्ज करें।|Enter a valid 10-digit Indian mobile number.', lang));
      return false;
    }
    if (area.trim().length < 2) {
      setError(translate('परिसराचे नाव आवश्यक आहे.|इलाके का नाम आवश्यक है।|Locality / area is required.', lang));
      return false;
    }
    if (subject.trim().length < 3 || issue.trim().length < 5) {
      setError(translate('विषय व थोडक्यात माहिती लिहा.|विषय और संक्षिप्त विवरण लिखें।|Provide a subject and brief issue summary.', lang));
      return false;
    }
    if (!consent) {
      setError(translate('पुढे जाण्यासाठी गोपनीयता संमती आवश्यक आहे.|आगे बढ़ने के लिए सहमति आवश्यक है।|Consent is required to submit this booking.', lang));
      return false;
    }
    setError('');
    return true;
  };

  const handleSubmit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<CitizenAppointment>('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          sessionId,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          area: area.trim(),
          ward: ward.trim(),
          category,
          subject: subject.trim(),
          issue: issue.trim(),
          lang: LANG_CODES[lang],
          consent: true,
          notifyConsent,
          idempotencyKey: idemKey,
          attachment: attachment
            ? {
                name: attachment.name,
                mimeType: attachment.mimeType,
                dataBase64: attachment.dataBase64,
              }
            : undefined,
        }),
      });
      saveRefLocally({
        ref: res.ref,
        type: 'appointment',
        phoneLast4: phone.trim().slice(-4),
        createdAt: res.createdAt,
      });
      setReceipt(res);
      onRefreshSchedule();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="office-flow">
      <ol className="office-steps" aria-label="Booking progress">
        <li className={step >= 1 ? 'active' : undefined}>1. {translate('सत्र|सत्र|Session', lang)}</li>
        <li className={step >= 2 ? 'active' : undefined}>2. {translate('माहिती|विवरण|Details', lang)}</li>
        <li className={step >= 3 ? 'active' : undefined}>3. {translate('तपासणी|समीक्षा|Verify', lang)}</li>
        <li className={step >= 4 ? 'active' : undefined}>4. {translate('निश्चित करा|पुष्टि|Confirm', lang)}</li>
      </ol>

      {error && <div className="office-alert error">{error}</div>}

      {step === 1 && (
        <div>
          {openSessions.length === 0 ? (
            <div className="office-empty">
              <p>
                {translate(
                  scheduleError ? 'वेळापत्रक सध्या उपलब्ध नाही. कृपया पुन्हा प्रयत्न करा.|समयसारणी उपलब्ध नहीं है। पुनः प्रयास करें।|Schedule unavailable. Please retry.' : 'सध्या कोणत्याही आगामी जनता दरबाराची नोंदणी सुरू नाही. जाहीर झाल्यानंतर येथे उपलब्ध सत्रे दिसतील.|अभी किसी आगामी जनता दरबार का पंजीकरण खुला नहीं है। तारीख घोषित होने पर सत्र यहाँ दिखेंगे।|No upcoming Janata Darbar sessions are open for booking right now. Sessions will appear here once published by the office.',
                  lang,
                )}
              </p>
            </div>
          ) : (
            <div className="session-list">
              {openSessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`session-pick${sessionId === s.id ? ' selected' : ''}`}
                  onClick={() => setSessionId(s.id)}
                >
                  <div className="session-pick-top">
                    <strong>{s.title}</strong>
                    <span className="session-chip open">
                      {getSessionStateLabel(s.state, lang)} · {s.available}/{s.capacity}
                    </span>
                  </div>
                  <div className="session-pick-meta">{formatIstDateTime(s.at, lang)}</div>
                  <div className="session-pick-meta">{s.venue}</div>
                  {s.instructions && <div className="session-pick-note">{s.instructions}</div>}
                </button>
              ))}
            </div>
          )}

          <div className="office-actions-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="office-btn primary"
              disabled={!selectedSession}
              onClick={() => {
                setError('');
                setStep(2);
              }}
            >
              {translate('पुढे जा →|आगे बढ़ें →|Continue →', lang)}
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="office-form">
          <div className="office-field-grid">
            <label className="office-field">
              <span>{translate('पूर्ण नाव *|पूरा नाम *|Full Name *', lang)}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={90} required />
            </label>
            <label className="office-field">
              <span>{translate('मोबाईल क्रमांक *|मोबाइल नंबर *|Mobile Number (10 digits) *', lang)}</span>
              <input
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="9XXXXXXXXX"
                required
              />
            </label>
          </div>

          <div className="office-field-grid">
            <label className="office-field">
              <span>{translate('परिसर / विभाग *|इलाका / क्षेत्र *|Area / Locality *', lang)}</span>
              <input value={area} onChange={(e) => setArea(e.target.value)} maxLength={160} required />
            </label>
            <label className="office-field">
              <span>{translate('ईमेल (ऐच्छिक)|ईमेल (वैकल्पिक)|Email (optional)', lang)}</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} />
            </label>
          </div>

          <div className="office-field-grid">
            <label className="office-field">
              <span>{translate('विषय श्रेणी *|श्रेणी *|Issue Category *', lang)}</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {COMPLAINT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {translate(c.label, lang)}
                  </option>
                ))}
              </select>
            </label>
            <label className="office-field">
              <span>{translate('प्रभाग क्र.|वार्ड सं.|Ward No.', lang)}</span>
              <input value={ward} onChange={(e) => setWard(e.target.value)} maxLength={20} />
            </label>
          </div>

          <label className="office-field">
            <span>{translate('मुद्द्याचे शीर्षक *|विषय *|Brief Subject *', lang)}</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={140} required />
          </label>

          <label className="office-field">
            <span>{translate('समस्येचे तपशील *|समस्या का विवरण *|Issue Details *', lang)}</span>
            <textarea
              rows={3}
              value={issue}
              onChange={(e) => setIssue(e.target.value)}
              maxLength={2000}
              required
            />
          </label>

          <label className="office-field">
            <span>
              {translate(
                'सपोर्टिंग कागदपत्र / फोटो (ऐच्छिक, कमाल 2 MB)|सहायक दस्तावेज़ / फ़ोटो (वैकल्पिक, अधिकतम 2 MB)|Supporting Document or Photo (optional, max 2 MB)',
                lang,
              )}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleFilePick}
            />
            {attachment && (
              <div className="upload-chip">
                <span>{attachment.name}</span>
                <button type="button" onClick={() => setAttachment(null)}>×</button>
              </div>
            )}
          </label>

          <label className="office-check">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              {translate(
                'माझी माहिती केवळ या जनता दरबार अर्जासाठी वापरण्यास माझी संमती आहे.|मैं केवल इस जनता दरबार आवेदन के लिए अपनी जानकारी के उपयोग की सहमति देता/देती हूँ।|I consent to using my details strictly for processing this Janata Darbar appointment.',
                lang,
              )}
            </span>
          </label>

          <label className="office-check">
            <input
              type="checkbox"
              checked={notifyConsent}
              onChange={(e) => setNotifyConsent(e.target.checked)}
            />
            <span>
              {translate(
                'SMS / WhatsApp द्वारे अद्यतने मिळवण्याची इच्छा आहे (सेवा उपलब्ध असल्यास).|SMS / WhatsApp अपडेट पाने की सहमति (सेवा सक्रिय होने पर)।|Opt in to status updates via SMS / WhatsApp when messaging service is configured.',
                lang,
              )}
            </span>
          </label>

          <div className="office-actions-row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="office-btn" onClick={() => setStep(1)}>
              {translate('← मागे|← पीछे|← Back', lang)}
            </button>
            <button
              type="button"
              className="office-btn primary"
              onClick={() => {
                if (validateStep2()) setStep(3);
              }}
            >
              {translate('पुढे जा →|आगे बढ़ें →|Continue →', lang)}
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="office-form">
          <div className="office-alert info">
            <strong>
              {translate('मोबाईल पडताळणी स्थिती|मोबाइल सत्यापन स्थिति|Mobile Verification Status', lang)}
            </strong>
            <p>
              {otpConfigured
                ? translate(
                    'OTP पडताळणी सेवा सक्रिय आहे.|OTP सत्यापन सेवा सक्रिय है।|External OTP verification is configured.',
                    lang,
                  )
                : translate(
                    'OTP प्रदाता अद्याप जोडलेला नाही. तुमची नोंदणी मोबाईल क्रमांक व संदर्भ आयडीवर आधारित ठेवली जाईल; कोणताही बनावट OTP वापरला जात नाही.|OTP प्रदाता अभी कॉन्फ़िगर नहीं है। आपका पंजीकरण मोबाइल नंबर और संदर्भ आईडी से ट्रैक होगा; कोई नक़ली OTP नहीं दिखाया जाता।|External OTP provider is not configured on this server. Your booking proceeds transparently without fake OTP verification; you will verify at the desk with your QR code and mobile number.',
                    lang,
                  )}
            </p>
          </div>

          <div className="office-actions-row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="office-btn" onClick={() => setStep(2)}>
              {translate('← मागे|← पीछे|← Back', lang)}
            </button>
            <button type="button" className="office-btn primary" onClick={() => setStep(4)}>
              {translate('तपशील तपासा →|विवरण जाँचें →|Review Details →', lang)}
            </button>
          </div>
        </div>
      )}

      {step === 4 && selectedSession && (
        <div className="office-form">
          <dl className="receipt-details">
            <dt>{translate('सत्र|सत्र|Session', lang)}</dt>
            <dd>{selectedSession.title}</dd>
            <dt>{translate('दिनांक व वेळ|तिथि व समय|Date & Time', lang)}</dt>
            <dd>{formatIstDateTime(selectedSession.at, lang)}</dd>
            <dt>{translate('ठिकाण|स्थान|Venue', lang)}</dt>
            <dd>{selectedSession.venue}</dd>
            <dt>{translate('नाव|नाम|Name', lang)}</dt>
            <dd>{name}</dd>
            <dt>{translate('मोबाईल|मोबाइल|Mobile', lang)}</dt>
            <dd>{phone}</dd>
            <dt>{translate('परिसर|इलाका|Area', lang)}</dt>
            <dd>{area}</dd>
            <dt>{translate('विषय|विषय|Subject', lang)}</dt>
            <dd>{subject}</dd>
          </dl>

          <div className="office-actions-row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="office-btn" onClick={() => setStep(3)}>
              {translate('← मागे|← पीछे|← Back', lang)}
            </button>
            <button
              type="button"
              className="office-btn primary"
              disabled={busy}
              onClick={handleSubmit}
            >
              {busy
                ? translate('नोंदणी होत आहे...|दर्ज हो रहा है...|Confirming...', lang)
                : translate('भेट निश्चित करा|भेंट की पुष्टि करें|Confirm Booking', lang)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ---------------- Independent Complaint Registration ---------------- */

const ComplaintFlow: React.FC<{
  lang: LangIndex;
  otpConfigured: boolean;
  onClose: () => void;
}> = ({ lang, otpConfigured, onClose }) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState(COMPLAINT_CATEGORIES[0].value);
  const [subject, setSubject] = useState('');
  const [issue, setIssue] = useState('');
  const [area, setArea] = useState('');
  const [location, setLocation] = useState('');
  const [landmark, setLandmark] = useState('');
  const [latLng, setLatLng] = useState('');
  const [municipalRef, setMunicipalRef] = useState('');
  const [attachments, setAttachments] = useState<EncodedUpload[]>([]);
  const [consent, setConsent] = useState(false);
  const [notifyConsent, setNotifyConsent] = useState(false);
  const [idemKey] = useState(() => makeIdempotencyKey());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<CitizenComplaint | null>(null);

  if (receipt) {
    return (
      <div className="receipt-wrap">
        <div className="receipt-card" id="printable-receipt">
          <div className="receipt-brand">
            <img src={gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL)} alt="" />
            <span>GBP<b>007</b></span>
            <span className="receipt-badge">{getCmpStatusLabel(receipt.status, lang)}</span>
          </div>
          <h3>
            {translate('तक्रार नोंदणी पोचपावती|शिकायत पंजीकरण रसीद|Complaint Acknowledgement', lang)}
          </h3>
          <div className="receipt-grid single">
            <div>
              <span className="receipt-label">
                {translate('संदर्भ क्रमांक|संदर्भ संख्या|Reference ID', lang)}
              </span>
              <strong className="receipt-ref">{receipt.ref}</strong>
            </div>
          </div>
          <dl className="receipt-details">
            <dt>{translate('श्रेणी|श्रेणी|Category', lang)}</dt>
            <dd>{receipt.category}</dd>
            <dt>{translate('विषय|विषय|Subject', lang)}</dt>
            <dd>{receipt.subject}</dd>
            <dt>{translate('परिसर|इलाका|Area', lang)}</dt>
            <dd>{receipt.area}</dd>
          </dl>
          <p className="receipt-note">
            {translate(
              'या संदर्भ क्रमांकाचा व तुमच्या मोबाईल क्रमांकाचा वापर करून तुम्ही स्थिती पाहू शकता.|इस संदर्भ संख्या और मोबाइल नंबर से आप कभी भी स्थिति देख सकते हैं।|Use this Reference ID and your mobile number in Track Application to check progress.',
              lang,
            )}
          </p>
        </div>

        <div className="office-actions-row no-print" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="office-btn primary" onClick={() => window.print()}>
            {translate('प्रिंट / PDF जतन करा|प्रिंट / PDF सहेजें|Print / Save PDF', lang)}
          </button>
          <button type="button" className="office-btn" onClick={onClose}>
            {translate('पूर्ण झाले|हो गया|Done', lang)}
          </button>
        </div>
      </div>
    );
  }

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const list = Array.from(e.target.files || []);
    if (attachments.length + list.length > 6) {
      setError(translate('कमाल ५ फोटो व १ PDF अपलोड करता येतील.|अधिकतम 5 फ़ोटो और 1 PDF अपलोड किए जा सकते हैं।|Maximum 6 attachments (up to 5 photos and 1 PDF).', lang));
      e.target.value = '';
      return;
    }
    try {
      const next: EncodedUpload[] = [];
      for (const file of list) {
        next.push(await encodeUploadFile(file));
      }
      setAttachments((prev) => [...prev, ...next]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid file');
    }
    e.target.value = '';
  };

  const handlePinGps = () => {
    if (!navigator.geolocation) {
      setError('Location permission is not available in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatLng(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
      },
      () => {
        setError('Could not read GPS location. You can enter landmark manually.');
      },
      { timeout: 8000 },
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError(translate('वैध १०-अंकी मोबाईल क्रमांक टाका.|वैध 10-अंकीय मोबाइल नंबर दर्ज करें।|Enter a valid 10-digit Indian mobile number.', lang));
      return;
    }
    if (!consent) {
      setError(translate('गोपनीयता संमती आवश्यक आहे.|सहमति आवश्यक है।|Please confirm consent.', lang));
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<CitizenComplaint>('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          category,
          subject: subject.trim(),
          issue: issue.trim(),
          area: area.trim(),
          location: location.trim(),
          landmark: landmark.trim(),
          latLng: latLng.trim(),
          municipalRef: municipalRef.trim(),
          lang: LANG_CODES[lang],
          consent: true,
          notifyConsent,
          idempotencyKey: idemKey,
          attachments: attachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            dataBase64: a.dataBase64,
          })),
        }),
      });
      saveRefLocally({
        ref: res.ref,
        type: 'complaint',
        phoneLast4: phone.trim().slice(-4),
        createdAt: res.createdAt,
      });
      setReceipt(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register complaint');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="office-form" onSubmit={handleSubmit}>
      {!otpConfigured && (
        <div className="office-alert info">
          {translate(
            'तुमचा संदर्भ क्रमांक व मोबाईल क्रमांकाद्वारे तक्रारीची स्थिती तपासता येईल.|संदर्भ संख्या और मोबाइल नंबर से आप शिकायत की स्थिति देख सकेंगे।|Track your complaint anytime using your Reference ID and registered mobile number.',
            lang,
          )}
        </div>
      )}

      {error && <div className="office-alert error">{error}</div>}

      <div className="office-field-grid">
        <label className="office-field">
          <span>{translate('पूर्ण नाव *|पूरा नाम *|Full Name *', lang)}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={90} required />
        </label>
        <label className="office-field">
          <span>{translate('मोबाईल क्रमांक *|मोबाइल नंबर *|Mobile Number *', lang)}</span>
          <input
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="9XXXXXXXXX"
            required
          />
        </label>
      </div>

      <label className="office-field">
        <span>{translate('तक्रार श्रेणी *|शिकायत श्रेणी *|Category *', lang)}</span>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {COMPLAINT_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {translate(c.label, lang)}
            </option>
          ))}
        </select>
      </label>

      <label className="office-field">
        <span>{translate('विषय *|विषय *|Subject *', lang)}</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={140} required />
      </label>

      <label className="office-field">
        <span>{translate('तपशील *|विवरण *|Detailed Description *', lang)}</span>
        <textarea rows={3} value={issue} onChange={(e) => setIssue(e.target.value)} maxLength={2400} required />
      </label>

      <div className="office-field-grid">
        <label className="office-field">
          <span>{translate('परिसर *|इलाका *|Locality / Area *', lang)}</span>
          <input value={area} onChange={(e) => setArea(e.target.value)} maxLength={160} required />
        </label>
        <label className="office-field">
          <span>{translate('नेमके ठिकाण *|सटीक स्थान *|Exact Location *', lang)}</span>
          <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={260} required />
        </label>
      </div>

      <div className="office-field-grid">
        <label className="office-field">
          <span>{translate('जवळची खूण (ऐच्छिक)|नज़दीकी पहचान (वैकल्पिक)|Landmark (optional)', lang)}</span>
          <input value={landmark} onChange={(e) => setLandmark(e.target.value)} maxLength={160} />
        </label>
        <label className="office-field">
          <span>{translate('पूर्वीचा मनपा संदर्भ क्र. (ऐच्छिक)|नगर निगम संदर्भ सं. (वैकल्पिक)|Municipal Ref No. (optional)', lang)}</span>
          <input value={municipalRef} onChange={(e) => setMunicipalRef(e.target.value)} maxLength={60} />
        </label>
      </div>

      <div className="office-field-grid">
        <label className="office-field">
          <span>{translate('GPS स्थान (ऐच्छिक)|GPS स्थान (वैकल्पिक)|GPS Pin (optional)', lang)}</span>
          <input value={latLng} onChange={(e) => setLatLng(e.target.value)} placeholder="19.4167, 72.8460" maxLength={60} />
        </label>
        <div className="office-field" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="office-btn" onClick={handlePinGps}>
            {translate('माझे स्थान घ्या|मेरा स्थान जोड़ें|Use Current Location', lang)}
          </button>
        </div>
      </div>

      <label className="office-field">
        <span>
          {translate(
            'फोटो / PDF पुरावा (कमाल ५ फोटो + १ PDF, प्रत्येकी ≤ 2 MB)|फ़ोटो / PDF प्रमाण (अधिकतम 5 फ़ोटो + 1 PDF, प्रत्येक ≤ 2 MB)|Photos / PDF Evidence (up to 5 photos + 1 PDF, ≤ 2 MB each)',
            lang,
          )}
        </span>
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={handleFiles}
        />
        {attachments.length > 0 && (
          <div className="upload-preview-list">
            {attachments.map((att, idx) => (
              <div className="upload-chip" key={`${att.name}-${idx}`}>
                {att.previewUrl && <img src={att.previewUrl} alt="" />}
                <span>{att.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </label>

      <label className="office-check">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>
          {translate(
            'तक्रार निवारणासाठी ही माहिती कार्यालयासोबत शेअर करण्यास माझी संमती आहे.|मैं शिकायत समाधान के लिए यह जानकारी कार्यालय के साथ साझा करने की सहमति देता/देती हूँ।|I consent to using this information strictly to resolve this civic complaint.',
            lang,
          )}
        </span>
      </label>

      <label className="office-check">
        <input
          type="checkbox"
          checked={notifyConsent}
          onChange={(e) => setNotifyConsent(e.target.checked)}
        />
        <span>
          {translate(
            'SMS / WhatsApp द्वारे अद्यतने मिळवा (सेवा उपलब्ध असल्यास).|SMS / WhatsApp अपडेट पाने की सहमति (सेवा सक्रिय होने पर)।|Opt in to status notifications when messaging service is configured.',
            lang,
          )}
        </span>
      </label>

      <div className="office-actions-row" style={{ justifyContent: 'flex-end' }}>
        <button type="submit" className="office-btn primary" disabled={busy}>
          {busy
            ? translate('नोंद होत आहे...|दर्ज हो रहा है...|Submitting...', lang)
            : translate('तक्रार नोंदवा|शिकायत दर्ज करें|Submit Complaint', lang)}
        </button>
      </div>
    </form>
  );
};

/* ---------------- Track & My Registrations ---------------- */

const TrackFlow: React.FC<{
  lang: LangIndex;
  onRefreshSchedule: () => void;
}> = ({ lang, onRefreshSchedule }) => {
  const [refInput, setRefInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [savedRefs] = useState<SavedRefEntry[]>(() => loadSavedRefs());
  const [record, setRecord] = useState<TrackedRecord | null>(null);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [noteInput, setNoteInput] = useState('');
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    return () => {
      Object.values(photoUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photoUrls]);

  const loadResolutionPhoto = async (filename: string, ref: string, phone: string) => {
    try {
      const res = await fetch(apiUrl('/api/citizen/photo'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref, phone, filename }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPhotoUrls((prev) => ({ ...prev, [filename]: url }));
    } catch {
      // Ignore photo fetch failure
    }
  };

  const handleLookup = async (e?: React.FormEvent, explicitRef?: string) => {
    e?.preventDefault();
    const targetRef = (explicitRef || refInput).trim().toUpperCase();
    const cleanPhone = phoneInput.replace(/\D/g, '').slice(0, 10);
    if (!targetRef || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError(
        translate(
          'वैध संदर्भ क्रमांक आणि १०-अंकी मोबाईल क्रमांक टाका.|वैध संदर्भ संख्या और 10-अंकीय मोबाइल नंबर दर्ज करें।|Enter both your Reference ID and 10-digit registered mobile number.',
          lang,
        ),
      );
      return;
    }
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const res = await apiFetch<TrackedRecord>('/api/track', {
        method: 'POST',
        body: JSON.stringify({ ref: targetRef, phone: cleanPhone }),
      });
      setRecord(res);
      if (res.type === 'complaint' && res.resolutionPhotos.length > 0) {
        res.resolutionPhotos.forEach((p) => loadResolutionPhoto(p.filename, res.ref, cleanPhone));
      }
    } catch (err) {
      setRecord(null);
      setError(err instanceof Error ? err.message : 'Not found');
    } finally {
      setBusy(false);
    }
  };

  const runComplaintAction = async (
    action: 'info' | 'confirm' | 'reopen' | 'feedback',
  ) => {
    if (!record || record.type !== 'complaint') return;
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const body: Record<string, unknown> = {
        ref: record.ref,
        phone: phoneInput.trim(),
        action,
      };
      if (action === 'info' || action === 'reopen') body.note = noteInput.trim();
      if (action === 'confirm') body.note = noteInput.trim() || 'Confirmed resolved by citizen.';
      if (action === 'feedback') {
        body.rating = rating;
        body.feedback = feedback.trim();
      }
      const updated = await apiFetch<CitizenComplaint>('/api/complaints/action', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setRecord(updated);
      setNoteInput('');
      setStatusMsg(translate('अद्यतन यशस्वी.|अपडेट सहेजा गया।|Update saved.', lang));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="office-flow">
      <form className="office-form" onSubmit={handleLookup}>
        <div className="office-field-grid">
          <label className="office-field">
            <span>{translate('संदर्भ क्रमांक *|संदर्भ संख्या *|Reference ID *', lang)}</span>
            <input
              value={refInput}
              onChange={(e) => setRefInput(e.target.value.toUpperCase())}
              placeholder="GBP-JD-..."
              required
            />
          </label>
          <label className="office-field">
            <span>{translate('नोंदणीकृत मोबाईल क्र. *|पंजीकृत मोबाइल नंबर *|Registered Mobile *', lang)}</span>
            <input
              type="tel"
              inputMode="numeric"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="9XXXXXXXXX"
              required
            />
          </label>
        </div>
        <div className="office-actions-row">
          <button type="submit" className="office-btn primary" disabled={busy}>
            {busy ? '...' : translate('स्थिती तपासा|स्थिति देखें|Check Status', lang)}
          </button>
        </div>
      </form>

      {savedRefs.length > 0 && !record && (
        <div className="saved-refs">
          <div className="receipt-label">
            {translate('या डिव्हाइसवरील अलीकडील नोंदी|इस डिवाइस पर हाल की प्रविष्टियाँ|Recent references saved on this device', lang)}
          </div>
          <div className="saved-refs-list">
            {savedRefs.map((entry) => (
              <button
                key={entry.ref}
                type="button"
                className="saved-ref-chip"
                onClick={() => setRefInput(entry.ref)}
              >
                <strong>{entry.ref}</strong>
                <span>···{entry.phoneLast4}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <div className="office-alert error">{error}</div>}
      {statusMsg && <div className="office-alert info">{statusMsg}</div>}

      {record && record.type === 'appointment' && (
        <AppointmentReceipt
          appt={record}
          lang={lang}
          phone={phoneInput}
          onCancelled={(updated) => {
            setRecord(updated);
            onRefreshSchedule();
          }}
          onDone={() => setRecord(null)}
        />
      )}

      {record && record.type === 'complaint' && (
        <div className="receipt-card">
          <div className="receipt-brand">
            <strong>{record.ref}</strong>
            <span className="receipt-badge">{getCmpStatusLabel(record.status, lang)}</span>
          </div>
          <dl className="receipt-details">
            <dt>{translate('श्रेणी|श्रेणी|Category', lang)}</dt>
            <dd>{record.category}</dd>
            <dt>{translate('विषय|विषय|Subject', lang)}</dt>
            <dd>{record.subject}</dd>
            {record.departmentName && (
              <>
                <dt>{translate('विभाग|विभाग|Department', lang)}</dt>
                <dd>{record.departmentName}</dd>
              </>
            )}
            {record.externalRef && (
              <>
                <dt>{translate('संदर्भ क्र.|संदर्भ सं.|External Ref', lang)}</dt>
                <dd>{record.externalRef}</dd>
              </>
            )}
            {record.expectedDate && (
              <>
                <dt>{translate('अपेक्षित दिनांक|अपेक्षित तिथि|Expected Follow-up', lang)}</dt>
                <dd>{record.expectedDate}</dd>
              </>
            )}
          </dl>

          <div className="timeline-block">
            <h4>{translate('अद्यतन इतिहास|अपडेट इतिहास|Status Timeline', lang)}</h4>
            <ul className="office-timeline">
              {record.updates.map((u, idx) => (
                <li key={`${u.at}-${idx}`}>
                  <div className="timeline-status">{getCmpStatusLabel(u.status, lang)}</div>
                  <div className="timeline-time">{formatIstDateTime(u.at, lang)}</div>
                  {u.note && <p>{u.note}</p>}
                </li>
              ))}
            </ul>
          </div>

          {record.resolutionPhotos.length > 0 && (
            <div className="timeline-block">
              <h4>{translate('निराकरण फोटो|समाधान फ़ोटो|Resolution Photos', lang)}</h4>
              <div className="resolution-photos">
                {record.resolutionPhotos.map((p) => (
                  photoUrls[p.filename] ? (
                    <img key={p.id} src={photoUrls[p.filename]} alt="Resolution evidence" />
                  ) : (
                    <span key={p.id} className="upload-chip">Loading...</span>
                  )
                ))}
              </div>
            </div>
          )}

          <div className="office-form no-print" style={{ marginTop: 14 }}>
            <label className="office-field">
              <span>{translate('अधिक माहिती / टिप्पणी|अतिरिक्त जानकारी / टिप्पणी|Add note or update', lang)}</span>
              <textarea rows={2} value={noteInput} onChange={(e) => setNoteInput(e.target.value)} maxLength={600} />
            </label>
            <div className="office-actions-row">
              <button
                type="button"
                className="office-btn"
                disabled={busy || noteInput.trim().length < 2}
                onClick={() => runComplaintAction('info')}
              >
                {translate('माहिती जोडा|जानकारी भेजें|Add Info', lang)}
              </button>
              {record.status === 'Resolved' && (
                <>
                  <button
                    type="button"
                    className="office-btn primary"
                    disabled={busy}
                    onClick={() => runComplaintAction('confirm')}
                  >
                    {translate('निराकरण मान्य करा|समाधान की पुष्टि करें|Confirm Resolved', lang)}
                  </button>
                  <button
                    type="button"
                    className="office-btn danger"
                    disabled={busy || noteInput.trim().length < 3}
                    onClick={() => runComplaintAction('reopen')}
                  >
                    {translate('पुन्हा उघडा|पुनः खोलें|Reopen', lang)}
                  </button>
                </>
              )}
            </div>

            {['Resolved', 'Closed'].includes(record.status) && !record.rating && (
              <div className="rating-box">
                <div className="receipt-label">
                  {translate('सेवेचे मूल्यांकन करा (१–५)|सेवा को रेट करें (1–5)|Rate resolution (1–5)', lang)}
                </div>
                <div className="office-field-grid">
                  <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
                    <option value={5}>5 — Excellent</option>
                    <option value={4}>4 — Good</option>
                    <option value={3}>3 — Fair</option>
                    <option value={2}>2 — Needs improvement</option>
                    <option value={1}>1 — Poor</option>
                  </select>
                  <input
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder={translate('अभिप्राय (ऐच्छिक)|फ़ीडबैक (वैकल्पिक)|Feedback (optional)', lang)}
                    maxLength={500}
                  />
                </div>
                <button
                  type="button"
                  className="office-btn primary"
                  disabled={busy}
                  onClick={() => runComplaintAction('feedback')}
                >
                  {translate('अभिप्राय पाठवा|फ़ीडबैक भेजें|Submit Rating', lang)}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ---------------- Privacy Notice ---------------- */

const PrivacyNotice: React.FC<{ lang: LangIndex; settings: PublicSettings | null }> = ({
  lang,
  settings,
}) => (
  <div className="office-privacy">
    <p>
      {translate(
        'जनता दरबार भेट आणि नागरी तक्रार नोंदणीसाठी गोळा केलेली माहिती (नाव, मोबाईल क्रमांक, परिसर, विषयाचा तपशील व जोडलेले फोटो) केवळ तुमचा अर्ज सोडवण्यासाठी आणि स्थिती कळवण्यासाठी वापरली जाते.|जनता दरबार भेंट और शिकायत के लिए एकत्रित जानकारी (नाम, मोबाइल नंबर, क्षेत्र, विषय व संलग्न फ़ोटो) केवल आपके आवेदन के समाधान और स्थिति बताने हेतु उपयोग की जाती है।|Information submitted for Janata Darbar bookings and civic complaints (name, mobile number, locality, issue details, and optional attachments) is used solely to process your request and communicate updates.',
        lang,
      )}
    </p>
    <ul>
      <li>
        {translate(
          'या नोंदणीमुळे कोणतीही राजकीय सदस्यता किंवा #TEAMGBP007 मध्ये आपोआप प्रवेश होत नाही.|इस पंजीकरण से कोई राजनीतिक सदस्यता या #TEAMGBP007 में स्वतः नामांकन नहीं होता।|Submitting a booking or complaint never auto-enrols you into #TEAMGBP007 or political mailing lists.',
          lang,
        )}
      </li>
      <li>
        {translate(
          'तुमचा मोबाईल क्रमांक, कागदपत्रे किंवा खाजगी माहिती सार्वजनिक टोकन स्क्रीनवर अथवा QR तपासणी पानावर दाखवली जात नाही.|आपका मोबाइल नंबर, दस्तावेज़ या निजी विवरण सार्वजनिक टोकन स्क्रीन या QR सत्यापन पृष्ठ पर नहीं दिखाए जाते।|Public token screens and QR verification pages display zero personal contact details or private attachments.',
          lang,
        )}
      </li>
      <li>
        {translate(
          'जोडलेले फोटो व कागदपत्रे सुरक्षित खाजगी संग्रहात ठेवली जातात आणि केवळ अधिकृत कार्यालय कर्मचारी व संदर्भासह पडताळलेल्या अर्जदारास दिसतात.|संलग्न फ़ोटो व दस्तावेज़ निजी संग्रहण में सुरक्षित रखे जाते हैं।|Uploaded files are validated, stored privately, and accessible only to authorized office staff and the verified applicant.',
          lang,
        )}
      </li>
      <li>
        {translate(
          'माहिती दुरुस्त किंवा हटवण्यासाठी जनसंपर्क कार्यालयाशी संपर्क साधा.|अपनी जानकारी सुधारने या हटाने के लिए जनसंपर्क कार्यालय से संपर्क करें।|To request correction or deletion of a record, contact the constituency office.',
          lang,
        )}
      </li>
    </ul>
    {settings?.officePhone && <p><strong>Office:</strong> {settings.officePhone}</p>}
    {settings?.officeEmail && <p><strong>Email:</strong> {settings.officeEmail}</p>}
  </div>
);
