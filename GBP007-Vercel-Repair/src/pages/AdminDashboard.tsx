import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { COMPLAINT_CATEGORIES } from '../data/gbpContent';
import { gbpAssetUrl } from '../utils/gbpHelpers';
import { apiFetch, apiUrl, formatIstShort, type DarbarSessionPublic, type PublicSettings } from '../utils/officeApi';

type AdminRole = 'super_admin' | 'office_admin' | 'staff' | 'viewer';
type AdminTab =
  | 'dashboard'
  | 'darbar'
  | 'appointments'
  | 'complaints'
  | 'departments'
  | 'notifications'
  | 'reports'
  | 'team'
  | 'settings'
  | 'security'
  | 'health'
  | 'audit-logs';

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  active: boolean;
  totpEnabled?: boolean;
  createdAt: string;
}

interface AdminAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  kind: 'evidence' | 'resolution';
  uploadedAt: string;
}

interface AdminAppointment {
  id: string;
  ref: string;
  verifyToken: string;
  sessionId: number;
  token: number;
  name: string;
  phone: string;
  email: string;
  area: string;
  ward: string;
  category: string;
  subject: string;
  issue: string;
  status: string;
  assignedOfficer: string;
  updates: { at: string; status: string; note: string; actor?: string }[];
  internalNotes: { id: string; at: string; actor: string; note: string }[];
  attachments: AdminAttachment[];
  createdAt: string;
  updatedAt: string;
}

interface AdminComplaint {
  id: string;
  ref: string;
  name: string;
  phone: string;
  category: string;
  subject: string;
  issue: string;
  area: string;
  location: string;
  landmark: string;
  latLng: string;
  municipalRef: string;
  externalRef: string;
  status: string;
  priority: string;
  departmentId: string;
  assignedStaffId: string;
  expectedDate: string;
  rating: number | null;
  feedback: string;
  updates: { at: string; status: string; note: string; actor?: string }[];
  internalNotes: { id: string; at: string; actor: string; note: string }[];
  attachments: AdminAttachment[];
  resolutionPhotos: AdminAttachment[];
  createdAt: string;
  updatedAt: string;
}

interface DepartmentItem {
  id: string;
  name: string;
  contactName: string;
  internalEmail: string;
  followUpDays: number;
  active: boolean;
}

interface NotificationItem {
  id: string;
  ref: string;
  status: string;
  phone: string;
  lang: string;
  token: number | null;
  tries: number;
  state: string;
  lastError: string;
  createdAt: string;
}

interface AuditEntry {
  id: string;
  at: string;
  actorName: string;
  role: string;
  action: string;
  target: string;
  summary: string;
}

interface OverviewData {
  sessions: DarbarSessionPublic[];
  appointments: AdminAppointment[];
  complaints: AdminComplaint[];
  departments: DepartmentItem[];
  notifications: NotificationItem[];
  auditLogs: AuditEntry[];
  team: AdminUser[];
  settings: PublicSettings;
  integrations: {
    otpConfigured: boolean;
    notifyConfigured: boolean;
    envPasswordConfigured: boolean;
    serverTimeMs: number;
  };
}

const ROLE_WEIGHT: Record<AdminRole, number> = {
  viewer: 1,
  staff: 2,
  office_admin: 3,
  super_admin: 4,
};

const NAV_ITEMS: { id: AdminTab; label: string; minRole?: AdminRole }[] = [
  { id: 'dashboard', label: 'Overview' },
  { id: 'darbar', label: 'Janata Darbar' },
  { id: 'appointments', label: 'Appointments & Queue' },
  { id: 'complaints', label: 'Complaints' },
  { id: 'departments', label: 'Departments' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'reports', label: 'Reports & Export', minRole: 'office_admin' },
  { id: 'team', label: 'Team & Roles', minRole: 'super_admin' },
  { id: 'settings', label: 'Settings', minRole: 'super_admin' },
  { id: 'security', label: 'Google Authenticator' },
  { id: 'health', label: 'System Health' },
  { id: 'audit-logs', label: 'Audit Logs' },
];

const SESSION_STATES = ['Draft', 'Open', 'Paused', 'Closed', 'Postponed', 'Cancelled', 'Completed'];
const APPT_STATUSES = ['Booked', 'Checked in', 'Waiting', 'Called', 'In meeting', 'Completed', 'Absent', 'Cancelled'];
const CMP_STATUSES = ['Received', 'Review', 'Assigned', 'Forwarded', 'Progress', 'InfoRequired', 'Resolved', 'Closed', 'Reopened'];
const PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'];

function toLocalDatetimeValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const AdminDashboard: React.FC<{ onGoHome: () => void; initialSubPath?: string }> = ({
  onGoHome,
  initialSubPath,
}) => {
  // Security: Bearer session token lives strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string>('');
  const [user, setUser] = useState<AdminUser | null>(null);
  const [authState, setAuthState] = useState<{ setupRequired: boolean; envPasswordConfigured: boolean } | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const clean = (initialSubPath || '').replace(/^\/+|\/+$/g, '');
    if (NAV_ITEMS.some((n) => n.id === clean)) return clean as AdminTab;
    return 'dashboard';
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  // Auth form fields
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [mfaPendingToken, setMfaPendingToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaEmail, setMfaEmail] = useState('');

  const lotusSrc = gbpAssetUrl('lotus.svg', import.meta.env.BASE_URL);

  useEffect(() => {
    apiFetch<{ setupRequired: boolean; envPasswordConfigured: boolean }>('/api/admin/auth-state')
      .then(setAuthState)
      .catch(() => setAuthState({ setupRequired: false, envPasswordConfigured: false }));
  }, []);

  const loadOverview = useCallback(async (tok: string) => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<OverviewData>('/api/admin/overview', {}, tok);
      setOverview(data);
    } catch (err) {
      const e = err as { status?: number; message?: string };
      if (e.status === 401) {
        setToken('');
        setUser(null);
        setOverview(null);
      }
      setError(e.message || 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) loadOverview(token);
  }, [token, loadOverview]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: AdminUser;
        totpSetupRecommended?: boolean;
      }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          name: authName.trim(),
          email: authEmail.trim(),
          password: authPassword,
        }),
      });
      setToken(res.token);
      setUser(res.user);
      setAuthPassword('');
      setAuthState({ setupRequired: false, envPasswordConfigured: false });
      if (res.totpSetupRecommended) {
        setActiveTab('security');
        setNotice('Account created. Scan the QR code below with Google Authenticator to secure your login.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        token?: string;
        user?: AdminUser;
        mfaRequired?: boolean;
        pendingToken?: string;
        email?: string;
      }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: authEmail.trim(), password: authPassword }),
      });
      if (res.mfaRequired && res.pendingToken) {
        setMfaPendingToken(res.pendingToken);
        setMfaEmail(res.email || authEmail.trim());
        setMfaCode('');
        setAuthPassword('');
        return;
      }
      if (res.token && res.user) {
        setToken(res.token);
        setUser(res.user);
        setAuthPassword('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AdminUser }>('/api/admin/login/verify-totp', {
        method: 'POST',
        body: JSON.stringify({
          pendingToken: mfaPendingToken,
          code: mfaCode.trim(),
        }),
      });
      setToken(res.token);
      setUser(res.user);
      setMfaPendingToken('');
      setMfaCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Authenticator code');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await apiFetch('/api/admin/logout', { method: 'POST' }, token).catch(() => {});
    }
    setToken('');
    setUser(null);
    setOverview(null);
    setMfaPendingToken('');
    setMfaCode('');
    setNotice('');
  };

  const canRole = (min: AdminRole) => Boolean(user && ROLE_WEIGHT[user.role] >= ROLE_WEIGHT[min]);

  const openProtectedFile = async (filename: string) => {
    try {
      const res = await fetch(apiUrl(`/api/admin/attachment/${encodeURIComponent(filename)}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('File unavailable');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open attachment');
    }
  };

  const downloadCsv = async (kind: 'appointments' | 'complaints') => {
    try {
      const res = await fetch(apiUrl(`/api/admin/export/${kind}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gbp007-${kind}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${kind} CSV.`);
      loadOverview(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  if (!token || !user) {
    return (
      <div className="adm-auth-page">
        <div className="adm-auth-card">
          <div className="adm-auth-brand">
            <img src={lotusSrc} alt="" />
            <span>GBP<i>007</i> Office Console</span>
          </div>

          {mfaPendingToken ? (
            <form className="adm-form" onSubmit={handleVerifyTotp}>
              <h1>Google Authenticator</h1>
              <p className="adm-muted">
                Enter the 6-digit verification code from Google Authenticator for{' '}
                <strong>{mfaEmail}</strong> (or an 8-character recovery code).
              </p>
              {error && <div className="adm-alert error">{error}</div>}
              <label>
                6-Digit Code or Recovery Code
                <input
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="123456"
                  required
                  autoComplete="one-time-code"
                  inputMode="text"
                  autoFocus
                />
              </label>
              <button type="submit" className="adm-btn primary" disabled={loading}>
                {loading ? 'Verifying...' : 'Verify & Sign In'}
              </button>
              <button
                type="button"
                className="adm-btn ghost"
                onClick={() => {
                  setMfaPendingToken('');
                  setMfaCode('');
                  setError('');
                }}
              >
                ← Back to Password
              </button>
            </form>
          ) : authState === null ? (
            <p className="adm-muted">Checking admin access status...</p>
          ) : authState.setupRequired ? (
            <form className="adm-form" onSubmit={handleBootstrap}>
              <h1>First-Run Super Admin Setup</h1>
              <p className="adm-muted">
                No administrator account exists yet. Create the first super-admin account to manage
                Janata Darbar sessions, appointments, and complaints. Password must be at least 12 characters.
              </p>
              {error && <div className="adm-alert error">{error}</div>}
              <label>
                Full Name
                <input value={authName} onChange={(e) => setAuthName(e.target.value)} required maxLength={80} />
              </label>
              <label>
                Admin Email
                <input type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} required maxLength={120} />
              </label>
              <label>
                Password (min 12 chars)
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  required
                  minLength={12}
                  autoComplete="new-password"
                />
              </label>
              <button type="submit" className="adm-btn primary" disabled={loading}>
                {loading ? 'Creating...' : 'Create Super Admin Account'}
              </button>
              <button type="button" className="adm-btn ghost" onClick={onGoHome}>
                ← Return to Public Site
              </button>
            </form>
          ) : (
            <form className="adm-form" onSubmit={handleLogin}>
              <h1>Office Staff Sign In</h1>
              <p className="adm-muted">
                {authState.envPasswordConfigured
                  ? 'Sign in with your administrator email (optional for env-managed super admin) and password.'
                  : 'Sign in using your registered office staff email and password. If Google Authenticator is enabled, you will be prompted for your 6-digit code next.'}
              </p>
              {error && <div className="adm-alert error">{error}</div>}
              <label>
                Email
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  required={!authState.envPasswordConfigured}
                  autoComplete="username"
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </label>
              <button type="submit" className="adm-btn primary" disabled={loading}>
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
              <button type="button" className="adm-btn ghost" onClick={onGoHome}>
                ← Return to Public Site
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => !item.minRole || canRole(item.minRole));

  return (
    <div className="adm-shell">
      <aside className={`adm-sidebar${mobileNavOpen ? ' open' : ''}`}>
        <div className="adm-brand">
          <img src={lotusSrc} alt="" />
          <div>
            <strong>GBP<i>007</i></strong>
            <small>Ward 18 Office</small>
          </div>
        </div>

        <nav className="adm-nav">
          {visibleNav.map((item) => (
            <button
              key={item.id}
              type="button"
              className={activeTab === item.id ? 'active' : undefined}
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
                window.history.replaceState(null, '', `/admin/${item.id}`);
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="adm-sidebar-foot">
          <div className="adm-user-meta">
            <strong>{user.name}</strong>
            <span>{user.role.replace('_', ' ')}</span>
          </div>
          <button type="button" className="adm-btn ghost small" onClick={onGoHome}>
            Public Site ↗
          </button>
          <button type="button" className="adm-btn danger small" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
      </aside>

      <div className="adm-main">
        <header className="adm-topbar">
          <button
            type="button"
            className="adm-btn ghost adm-burger"
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            ☰ Menu
          </button>
          <h1>{NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Admin'}</h1>
          <div className="adm-topbar-actions">
            <button
              type="button"
              className="adm-btn ghost small"
              disabled={loading}
              onClick={() => loadOverview(token)}
            >
              {loading ? 'Refreshing...' : '↻ Refresh'}
            </button>
          </div>
        </header>

        <div className="adm-content">
          {error && <div className="adm-alert error">{error}</div>}
          {notice && <div className="adm-alert info">{notice}</div>}
          {!user.totpEnabled && activeTab !== 'security' && (
            <div className="adm-alert info" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>Protect this admin account by enabling Google Authenticator two-factor authentication.</span>
              <button type="button" className="adm-btn primary small" onClick={() => setActiveTab('security')}>
                Set Up Google Authenticator
              </button>
            </div>
          )}

          {!overview ? (
            <p className="adm-muted">Loading records...</p>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <OverviewPanel overview={overview} />
              )}
              {activeTab === 'darbar' && (
                <SessionsPanel
                  overview={overview}
                  token={token}
                  canEdit={canRole('office_admin')}
                  onSaved={(msg) => { setNotice(msg); loadOverview(token); }}
                  onError={setError}
                />
              )}
              {activeTab === 'appointments' && (
                <AppointmentsPanel
                  overview={overview}
                  token={token}
                  canEdit={canRole('staff')}
                  onSaved={(msg) => { setNotice(msg); loadOverview(token); }}
                  onError={setError}
                  onOpenFile={openProtectedFile}
                />
              )}
              {activeTab === 'complaints' && (
                <ComplaintsPanel
                  overview={overview}
                  token={token}
                  canEdit={canRole('staff')}
                  onSaved={(msg) => { setNotice(msg); loadOverview(token); }}
                  onError={setError}
                  onOpenFile={openProtectedFile}
                />
              )}
              {activeTab === 'departments' && (
                <DepartmentsPanel
                  overview={overview}
                  token={token}
                  canEdit={canRole('office_admin')}
                  onSaved={(msg) => { setNotice(msg); loadOverview(token); }}
                  onError={setError}
                />
              )}
              {activeTab === 'notifications' && (
                <NotificationsPanel
                  overview={overview}
                  token={token}
                  canEdit={canRole('office_admin')}
                  onSaved={(msg) => { setNotice(msg); loadOverview(token); }}
                  onError={setError}
                />
              )}
              {activeTab === 'reports' && (
                <ReportsPanel overview={overview} onExport={downloadCsv} />
              )}
              {activeTab === 'team' && canRole('super_admin') && (
                <TeamPanel
                  overview={overview}
                  token={token}
                  onSaved={(msg) => { setNotice(msg); loadOverview(token); }}
                  onError={setError}
                />
              )}
              {activeTab === 'settings' && canRole('super_admin') && (
                <SettingsPanel
                  overview={overview}
                  token={token}
                  onSaved={(msg) => { setNotice(msg); loadOverview(token); }}
                  onError={setError}
                />
              )}
              {activeTab === 'security' && (
                <SecurityPanel
                  user={user}
                  token={token}
                  onUserUpdated={(next) => setUser(next)}
                  onSaved={(msg) => { setNotice(msg); loadOverview(token); }}
                  onError={setError}
                />
              )}
              {activeTab === 'health' && (
                <HealthPanel token={token} />
              )}
              {activeTab === 'audit-logs' && (
                <AuditLogsPanel logs={overview.auditLogs} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------------- Overview Panel ---------------- */

const OverviewPanel: React.FC<{ overview: OverviewData }> = ({ overview }) => {
  const [rangeDays, setRangeDays] = useState(0); // 0 = all time
  const cutoff = rangeDays > 0 ? Date.now() - rangeDays * 86400_000 : 0;

  const appts = useMemo(
    () => overview.appointments.filter((a) => !cutoff || Date.parse(a.createdAt) >= cutoff),
    [overview.appointments, cutoff],
  );
  const cmps = useMemo(
    () => overview.complaints.filter((c) => !cutoff || Date.parse(c.createdAt) >= cutoff),
    [overview.complaints, cutoff],
  );

  const openCmps = cmps.filter((c) => !['Resolved', 'Closed'].includes(c.status)).length;
  const resolvedCmps = cmps.filter((c) => ['Resolved', 'Closed'].includes(c.status)).length;
  const openSessions = overview.sessions.filter((s) => s.state === 'Open').length;

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    cmps.forEach((c) => map.set(c.category, (map.get(c.category) || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [cmps]);
  const maxCat = Math.max(1, ...byCategory.map(([, n]) => n));

  return (
    <div className="adm-stack">
      <div className="adm-row-between">
        <p className="adm-muted">Real live counts from the office database (zero placeholder metrics).</p>
        <select value={rangeDays} onChange={(e) => setRangeDays(Number(e.target.value))}>
          <option value={0}>All time</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </div>

      <div className="adm-kpi-grid">
        <div className="adm-kpi"><span>Open Darbar Sessions</span><strong>{openSessions}</strong></div>
        <div className="adm-kpi"><span>Appointments</span><strong>{appts.length}</strong></div>
        <div className="adm-kpi"><span>Open Complaints</span><strong>{openCmps}</strong></div>
        <div className="adm-kpi"><span>Resolved / Closed</span><strong>{resolvedCmps}</strong></div>
      </div>

      <div className="adm-two-col">
        <section className="adm-card">
          <h3>Complaints by Category</h3>
          {byCategory.length === 0 ? (
            <p className="adm-muted">No complaints recorded yet.</p>
          ) : (
            <div className="adm-bars">
              {byCategory.map(([cat, count]) => (
                <div className="adm-bar-row" key={cat}>
                  <span>{cat}</span>
                  <div className="adm-bar-track">
                    <div className="adm-bar-fill" style={{ width: `${(count / maxCat) * 100}%` }} />
                  </div>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="adm-card">
          <h3>Integration Status</h3>
          <dl className="adm-dl">
            <dt>OTP Verification</dt>
            <dd>{overview.integrations.otpConfigured ? 'Configured' : 'Not configured (honest no-OTP mode)'}</dd>
            <dt>SMS / WhatsApp Webhook</dt>
            <dd>{overview.integrations.notifyConfigured ? 'Configured' : 'Not configured (queued locally)'}</dd>
            <dt>Admin Env Password</dt>
            <dd>{overview.integrations.envPasswordConfigured ? 'Managed via ADMIN_PASSWORD env' : 'Database-managed accounts'}</dd>
            <dt>Registrations</dt>
            <dd>{overview.settings.registrationEnabled ? 'Open' : 'Paused'}</dd>
          </dl>
        </section>
      </div>
    </div>
  );
};

/* ---------------- Sessions Panel ---------------- */

const SessionsPanel: React.FC<{
  overview: OverviewData;
  token: string;
  canEdit: boolean;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ overview, token, canEdit, onSaved, onError }) => {
  const [id, setId] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [at, setAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [venue, setVenue] = useState('');
  const [address, setAddress] = useState('');
  const [mapUrl, setMapUrl] = useState('');
  const [capacity, setCapacity] = useState(50);
  const [state, setState] = useState('Draft');
  const [instructions, setInstructions] = useState('');

  const reset = () => {
    setId(0); setTitle(''); setAt(''); setEndAt(''); setVenue(''); setAddress(''); setMapUrl('');
    setCapacity(50); setState('Draft'); setInstructions('');
  };

  const editSession = (s: DarbarSessionPublic) => {
    setId(s.id); setTitle(s.title); setAt(toLocalDatetimeValue(s.at)); setEndAt(toLocalDatetimeValue(s.endAt));
    setVenue(s.venue); setAddress(s.address); setMapUrl(s.mapUrl); setCapacity(s.capacity);
    setState(s.state); setInstructions(s.instructions);
  };

  const saveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    try {
      await apiFetch('/api/admin/sessions', {
        method: 'POST',
        body: JSON.stringify({
          id: id || undefined,
          title,
          at: new Date(at).toISOString(),
          endAt: endAt ? new Date(endAt).toISOString() : undefined,
          venue,
          address,
          mapUrl,
          capacity: Number(capacity),
          state,
          instructions,
        }),
      }, token);
      reset();
      onSaved(id ? 'Session updated.' : 'Session created.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save session');
    }
  };

  return (
    <div className="adm-stack">
      {canEdit && (
        <section className="adm-card">
          <h3>{id ? `Edit Session #${id}` : 'Create Janata Darbar Session'}</h3>
          <form className="adm-form" onSubmit={saveSession}>
            <div className="adm-grid-2">
              <label>Title *<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
              <label>State
                <select value={state} onChange={(e) => setState(e.target.value)}>
                  {SESSION_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </label>
              <label>Starts (Local Time) *<input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} required /></label>
              <label>Ends (Local Time)<input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} /></label>
              <label>Venue *<input value={venue} onChange={(e) => setVenue(e.target.value)} required /></label>
              <label>Capacity *<input type="number" min={1} max={5000} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} required /></label>
              <label>Address<input value={address} onChange={(e) => setAddress(e.target.value)} /></label>
              <label>Map URL<input value={mapUrl} onChange={(e) => setMapUrl(e.target.value)} placeholder="https://maps.app.goo.gl/..." /></label>
            </div>
            <label>Visitor Instructions<textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></label>
            <div className="adm-actions">
              <button type="submit" className="adm-btn primary">{id ? 'Update Session' : 'Create Session'}</button>
              {id > 0 && <button type="button" className="adm-btn ghost" onClick={reset}>Cancel Edit</button>}
            </div>
          </form>
        </section>
      )}

      <section className="adm-card">
        <div className="adm-row-between">
          <h3>Scheduled Sessions ({overview.sessions.length})</h3>
          <button type="button" className="adm-btn ghost small" onClick={() => window.print()}>Print Sheet</button>
        </div>
        {overview.sessions.length === 0 ? (
          <p className="adm-muted">No sessions created yet.</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>Title</th><th>When (IST)</th><th>Venue</th><th>Seats</th><th>State</th>{canEdit && <th>Action</th>}</tr>
              </thead>
              <tbody>
                {overview.sessions.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.title}</strong></td>
                    <td>{formatIstShort(s.at)}</td>
                    <td>{s.venue}</td>
                    <td>{s.bookedCount}/{s.capacity}</td>
                    <td><span className={`adm-badge ${s.state.toLowerCase()}`}>{s.state}</span></td>
                    {canEdit && (
                      <td>
                        <button type="button" className="adm-btn ghost small" onClick={() => editSession(s)}>Edit</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

/* ---------------- Appointments & Queue Panel ---------------- */

const AppointmentsPanel: React.FC<{
  overview: OverviewData;
  token: string;
  canEdit: boolean;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
  onOpenFile: (filename: string) => void;
}> = ({ overview, token, canEdit, onSaved, onError, onOpenFile }) => {
  const [search, setSearch] = useState('');
  const [filterSession, setFilterSession] = useState<number>(0);
  const [selected, setSelected] = useState<AdminAppointment | null>(null);
  const [nextStatus, setNextStatus] = useState('Checked in');
  const [publicNote, setPublicNote] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [walkName, setWalkName] = useState('');
  const [walkPhone, setWalkPhone] = useState('');
  const [walkArea, setWalkArea] = useState('');
  const [walkSessionId, setWalkSessionId] = useState<number>(overview.sessions[0]?.id || 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overview.appointments.filter((a) => {
      if (filterSession && a.sessionId !== filterSession) return false;
      if (!q) return true;
      return `${a.ref} ${a.name} ${a.phone} ${a.area} ${a.token}`.toLowerCase().includes(q);
    });
  }, [overview.appointments, search, filterSession]);

  const updateAppt = async (ref: string, status: string, pub = '', intN = '') => {
    onError('');
    try {
      await apiFetch('/api/admin/appointments/update', {
        method: 'POST',
        body: JSON.stringify({ ref, status, note: pub, internalNote: intN }),
      }, token);
      setPublicNote('');
      setInternalNote('');
      setSelected(null);
      onSaved(`Updated ${ref} → ${status}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const addWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    try {
      await apiFetch('/api/admin/appointments/walkin', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: walkSessionId,
          name: walkName,
          phone: walkPhone,
          area: walkArea,
          subject: 'Walk-in visit',
        }),
      }, token);
      setWalkName(''); setWalkPhone(''); setWalkArea('');
      onSaved('Walk-in registered.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Walk-in failed');
    }
  };

  const convertToComplaint = async (ref: string) => {
    onError('');
    try {
      await apiFetch('/api/admin/appointments/convert', {
        method: 'POST',
        body: JSON.stringify({ ref }),
      }, token);
      onSaved(`Converted ${ref} to civic complaint.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Conversion failed');
    }
  };

  return (
    <div className="adm-stack">
      {canEdit && overview.sessions.length > 0 && (
        <section className="adm-card">
          <h3>Register Walk-In</h3>
          <form className="adm-inline-form" onSubmit={addWalkIn}>
            <select value={walkSessionId} onChange={(e) => setWalkSessionId(Number(e.target.value))}>
              {overview.sessions.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
            <input placeholder="Citizen name" value={walkName} onChange={(e) => setWalkName(e.target.value)} required />
            <input placeholder="10-digit mobile" value={walkPhone} onChange={(e) => setWalkPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} required />
            <input placeholder="Area / Locality" value={walkArea} onChange={(e) => setWalkArea(e.target.value)} required />
            <button type="submit" className="adm-btn primary small">Add Walk-in</button>
          </form>
        </section>
      )}

      <section className="adm-card">
        <div className="adm-row-between">
          <h3>Appointments ({filtered.length})</h3>
          <div className="adm-actions">
            <input placeholder="Search ref, name, mobile..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <select value={filterSession} onChange={(e) => setFilterSession(Number(e.target.value))}>
              <option value={0}>All Sessions</option>
              {overview.sessions.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="adm-muted">No matching appointments.</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>Token</th><th>Ref</th><th>Citizen</th><th>Area</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {filtered.map((a) => (
                  <tr key={a.id}>
                    <td><strong>#{a.token}</strong></td>
                    <td>{a.ref}</td>
                    <td>{a.name}<br /><small>{a.phone}</small></td>
                    <td>{a.area}</td>
                    <td><span className="adm-badge">{a.status}</span></td>
                    <td>
                      <div className="adm-actions">
                        <button type="button" className="adm-btn ghost small" onClick={() => { setSelected(a); setNextStatus(a.status); }}>
                          Manage
                        </button>
                        {canEdit && (
                          <button type="button" className="adm-btn ghost small" onClick={() => convertToComplaint(a.ref)}>
                            → Complaint
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <section className="adm-card highlight">
          <div className="adm-row-between">
            <h3>{selected.ref} · Token #{selected.token} — {selected.name}</h3>
            <button type="button" className="adm-btn ghost small" onClick={() => setSelected(null)}>Close</button>
          </div>
          <p><strong>Subject:</strong> {selected.subject}</p>
          <p>{selected.issue}</p>
          {selected.attachments.length > 0 && (
            <div className="adm-actions">
              {selected.attachments.map((att) => (
                <button key={att.id} type="button" className="adm-btn ghost small" onClick={() => onOpenFile(att.filename)}>
                  📎 {att.filename}
                </button>
              ))}
            </div>
          )}
          {canEdit && (
            <div className="adm-form">
              <div className="adm-grid-2">
                <label>Status
                  <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                    {APPT_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </label>
                <div className="adm-actions" style={{ alignSelf: 'end' }}>
                  <button type="button" className="adm-btn ghost small" onClick={() => updateAppt(selected.ref, 'Checked in')}>Check in</button>
                  <button type="button" className="adm-btn ghost small" onClick={() => updateAppt(selected.ref, 'Called')}>Call Next</button>
                  <button type="button" className="adm-btn ghost small" onClick={() => updateAppt(selected.ref, 'Completed')}>Complete</button>
                </div>
              </div>
              <label>Citizen-Visible Update Note (shown on Track)<textarea rows={2} value={publicNote} onChange={(e) => setPublicNote(e.target.value)} /></label>
              <label>Private Internal Note (staff only)<textarea rows={2} value={internalNote} onChange={(e) => setInternalNote(e.target.value)} /></label>
              <button type="button" className="adm-btn primary" onClick={() => updateAppt(selected.ref, nextStatus, publicNote, internalNote)}>
                Save Update
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

/* ---------------- Complaints Panel (Table + Board) ---------------- */

const ComplaintsPanel: React.FC<{
  overview: OverviewData;
  token: string;
  canEdit: boolean;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
  onOpenFile: (filename: string) => void;
}> = ({ overview, token, canEdit, onSaved, onError, onOpenFile }) => {
  const [view, setView] = useState<'table' | 'board'>('table');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminComplaint | null>(null);
  const [status, setStatus] = useState('Received');
  const [priority, setPriority] = useState('Normal');
  const [departmentId, setDepartmentId] = useState('');
  const [externalRef, setExternalRef] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [publicNote, setPublicNote] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [resFile, setResFile] = useState<File | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overview.complaints.filter((c) => {
      if (!q) return true;
      return `${c.ref} ${c.name} ${c.phone} ${c.category} ${c.subject} ${c.area}`.toLowerCase().includes(q);
    });
  }, [overview.complaints, search]);

  const openComplaint = (c: AdminComplaint) => {
    setSelected(c);
    setStatus(c.status);
    setPriority(c.priority);
    setDepartmentId(c.departmentId);
    setExternalRef(c.externalRef);
    setExpectedDate(c.expectedDate);
    setPublicNote('');
    setInternalNote('');
    setResFile(null);
  };

  const saveUpdate = async () => {
    if (!selected) return;
    onError('');
    try {
      let resolutionPhoto: { name: string; mimeType: string; dataBase64: string } | undefined;
      if (resFile) {
        const reader = new FileReader();
        const b64 = await new Promise<string>((resolve, reject) => {
          reader.onerror = () => reject(new Error('Read failed'));
          reader.onload = () => {
            const s = String(reader.result || '');
            resolve(s.includes(',') ? s.slice(s.indexOf(',') + 1) : s);
          };
          reader.readAsDataURL(resFile);
        });
        resolutionPhoto = { name: resFile.name, mimeType: resFile.type, dataBase64: b64 };
      }
      await apiFetch('/api/admin/complaints/update', {
        method: 'POST',
        body: JSON.stringify({
          ref: selected.ref,
          status,
          priority,
          departmentId,
          externalRef,
          expectedDate,
          note: publicNote,
          internalNote,
          resolutionPhoto,
        }),
      }, token);
      setSelected(null);
      onSaved(`Complaint ${selected.ref} updated.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <div className="adm-row-between">
          <h3>Civic Complaints ({filtered.length})</h3>
          <div className="adm-actions">
            <input placeholder="Search ref, area, subject..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <button type="button" className={`adm-btn small ${view === 'table' ? 'primary' : 'ghost'}`} onClick={() => setView('table')}>Table</button>
            <button type="button" className={`adm-btn small ${view === 'board' ? 'primary' : 'ghost'}`} onClick={() => setView('board')}>Board</button>
          </div>
        </div>

        {view === 'table' ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>Ref</th><th>Category / Subject</th><th>Citizen</th><th>Area</th><th>Priority</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.ref}</strong></td>
                    <td>{c.category}<br /><small>{c.subject}</small></td>
                    <td>{c.name}<br /><small>{c.phone}</small></td>
                    <td>{c.area}</td>
                    <td>{c.priority}</td>
                    <td><span className="adm-badge">{c.status}</span></td>
                    <td><button type="button" className="adm-btn ghost small" onClick={() => openComplaint(c)}>Manage</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="adm-board">
            {['Received', 'Review', 'Assigned', 'Progress', 'Resolved', 'Closed'].map((col) => (
              <div className="adm-board-col" key={col}>
                <h4>{col} ({filtered.filter((c) => c.status === col).length})</h4>
                {filtered.filter((c) => c.status === col).map((c) => (
                  <button key={c.id} type="button" className="adm-board-card" onClick={() => openComplaint(c)}>
                    <strong>{c.ref}</strong>
                    <span>{c.subject}</span>
                    <small>{c.area} · {c.priority}</small>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {selected && (
        <section className="adm-card highlight">
          <div className="adm-row-between">
            <h3>{selected.ref} — {selected.subject}</h3>
            <button type="button" className="adm-btn ghost small" onClick={() => setSelected(null)}>Close</button>
          </div>
          <p>{selected.issue}</p>
          <p className="adm-muted">Location: {selected.location} {selected.landmark ? `(${selected.landmark})` : ''} {selected.latLng ? `· GPS: ${selected.latLng}` : ''}</p>
          {(selected.attachments.length > 0 || selected.resolutionPhotos.length > 0) && (
            <div className="adm-actions">
              {selected.attachments.map((att) => (
                <button key={att.id} type="button" className="adm-btn ghost small" onClick={() => onOpenFile(att.filename)}>📎 Evidence</button>
              ))}
              {selected.resolutionPhotos.map((att) => (
                <button key={att.id} type="button" className="adm-btn ghost small" onClick={() => onOpenFile(att.filename)}>✓ Resolution Photo</button>
              ))}
            </div>
          )}

          {selected.internalNotes.length > 0 && (
            <div className="adm-note-box">
              <strong>Private Staff Notes (never shown to citizens)</strong>
              {selected.internalNotes.map((n) => (
                <div key={n.id}><small>{formatIstShort(n.at)} · {n.actor}:</small> {n.note}</div>
              ))}
            </div>
          )}

          {canEdit && (
            <div className="adm-form">
              <div className="adm-grid-2">
                <label>Status
                  <select value={status} onChange={(e) => setStatus(e.target.value)}>
                    {CMP_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </label>
                <label>Priority
                  <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                    {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </label>
                <label>Department
                  <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                    <option value="">Unassigned</option>
                    {overview.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </label>
                <label>Expected Follow-up Date
                  <input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
                </label>
                <label>External Municipal Ref
                  <input value={externalRef} onChange={(e) => setExternalRef(e.target.value)} />
                </label>
                <label>Upload Resolution Photo (JPG/PNG/WebP)
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setResFile(e.target.files?.[0] || null)} />
                </label>
              </div>
              <label>Citizen-Visible Update Note (shown on Track)<textarea rows={2} value={publicNote} onChange={(e) => setPublicNote(e.target.value)} /></label>
              <label>Private Internal Staff Note (hidden from citizen)<textarea rows={2} value={internalNote} onChange={(e) => setInternalNote(e.target.value)} /></label>
              <button type="button" className="adm-btn primary" onClick={saveUpdate}>Save Complaint Update</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

/* ---------------- Departments Panel ---------------- */

const DepartmentsPanel: React.FC<{
  overview: OverviewData;
  token: string;
  canEdit: boolean;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ overview, token, canEdit, onSaved, onError }) => {
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [followUpDays, setFollowUpDays] = useState(7);

  const addDept = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    try {
      await apiFetch('/api/admin/departments', {
        method: 'POST',
        body: JSON.stringify({ name, contactName, followUpDays: Number(followUpDays), active: true }),
      }, token);
      setName(''); setContactName(''); setFollowUpDays(7);
      onSaved('Department saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed');
    }
  };

  return (
    <div className="adm-stack">
      {canEdit && (
        <section className="adm-card">
          <h3>Add Department</h3>
          <form className="adm-inline-form" onSubmit={addDept}>
            <input placeholder="Department name" value={name} onChange={(e) => setName(e.target.value)} required />
            <input placeholder="Contact person" value={contactName} onChange={(e) => setContactName(e.target.value)} />
            <input type="number" min={1} max={90} value={followUpDays} onChange={(e) => setFollowUpDays(Number(e.target.value))} />
            <button type="submit" className="adm-btn primary small">Save</button>
          </form>
        </section>
      )}
      <section className="adm-card">
        <h3>Departments ({overview.departments.length})</h3>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Name</th><th>Contact</th><th>SLA (days)</th><th>Status</th></tr></thead>
            <tbody>
              {overview.departments.map((d) => (
                <tr key={d.id}>
                  <td><strong>{d.name}</strong></td>
                  <td>{d.contactName || '—'}</td>
                  <td>{d.followUpDays}</td>
                  <td>{d.active ? 'Active' : 'Inactive'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

/* ---------------- Notifications Panel ---------------- */

const NotificationsPanel: React.FC<{
  overview: OverviewData;
  token: string;
  canEdit: boolean;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ overview, token, canEdit, onSaved, onError }) => {
  const retry = async (id: string) => {
    try {
      await apiFetch('/api/admin/notifications/retry', { method: 'POST', body: JSON.stringify({ id }) }, token);
      onSaved('Notification requeued.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Retry failed');
    }
  };

  return (
    <section className="adm-card">
      <div className="adm-row-between">
        <h3>Notification Queue ({overview.notifications.length})</h3>
        <span className="adm-badge">
          {overview.integrations.notifyConfigured ? 'Webhook Active' : 'Webhook Not Configured'}
        </span>
      </div>
      {overview.notifications.length === 0 ? (
        <p className="adm-muted">No queued notifications yet.</p>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Ref</th><th>Status</th><th>Mobile</th><th>State</th><th>Error</th>{canEdit && <th>Retry</th>}</tr></thead>
            <tbody>
              {overview.notifications.map((n) => (
                <tr key={n.id}>
                  <td>{n.ref}</td>
                  <td>{n.status}</td>
                  <td>{n.phone}</td>
                  <td>{n.state}</td>
                  <td><small>{n.lastError || '—'}</small></td>
                  {canEdit && (
                    <td><button type="button" className="adm-btn ghost small" onClick={() => retry(n.id)}>Retry</button></td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

/* ---------------- Reports Panel ---------------- */

const ReportsPanel: React.FC<{
  overview: OverviewData;
  onExport: (kind: 'appointments' | 'complaints') => void;
}> = ({ overview, onExport }) => (
  <section className="adm-card">
    <h3>Exports & Printable Reports</h3>
    <p className="adm-muted">
      CSV exports sanitize spreadsheet formulas automatically and are logged in the audit trail.
    </p>
    <div className="adm-actions" style={{ marginTop: 14 }}>
      <button type="button" className="adm-btn primary" onClick={() => onExport('appointments')}>
        Export Appointments CSV ({overview.appointments.length})
      </button>
      <button type="button" className="adm-btn primary" onClick={() => onExport('complaints')}>
        Export Complaints CSV ({overview.complaints.length})
      </button>
      <button type="button" className="adm-btn ghost" onClick={() => window.print()}>
        Print Current Report / PDF
      </button>
    </div>
    <p className="adm-muted" style={{ marginTop: 16 }}>
      Supported complaint categories: {COMPLAINT_CATEGORIES.length} civic categories.
    </p>
  </section>
);

/* ---------------- Team Panel ---------------- */

const TeamPanel: React.FC<{
  overview: OverviewData;
  token: string;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ overview, token, onSaved, onError }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AdminRole>('staff');
  const [password, setPassword] = useState('');

  const addMember = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    try {
      await apiFetch('/api/admin/team', {
        method: 'POST',
        body: JSON.stringify({ name, email, role, password }),
      }, token);
      setName(''); setEmail(''); setPassword('');
      onSaved('Team member added.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add member');
    }
  };

  const toggleActive = async (id: string, active: boolean) => {
    try {
      await apiFetch('/api/admin/team/revoke', { method: 'POST', body: JSON.stringify({ id, active }) }, token);
      onSaved(active ? 'Account restored.' : 'Account revoked.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <h3>Add Team Member</h3>
        <form className="adm-form" onSubmit={addMember}>
          <div className="adm-grid-2">
            <label>Name *<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label>Email *<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
            <label>Role
              <select value={role} onChange={(e) => setRole(e.target.value as AdminRole)}>
                <option value="viewer">Viewer</option>
                <option value="staff">Staff</option>
                <option value="office_admin">Office Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </label>
            <label>Initial Password (min 12 chars) *<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={12} /></label>
          </div>
          <button type="submit" className="adm-btn primary">Create Account</button>
        </form>
      </section>

      <section className="adm-card">
        <h3>Team Accounts ({overview.team.length})</h3>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {overview.team.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>{u.email}</td>
                  <td>{u.role}</td>
                  <td>{u.active ? 'Active' : 'Revoked'}</td>
                  <td>
                    <button type="button" className="adm-btn ghost small" onClick={() => toggleActive(u.id, !u.active)}>
                      {u.active ? 'Revoke' : 'Restore'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

/* ---------------- Settings Panel ---------------- */

const SettingsPanel: React.FC<{
  overview: OverviewData;
  token: string;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ overview, token, onSaved, onError }) => {
  const [form, setForm] = useState<PublicSettings>(overview.settings);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    onError('');
    try {
      await apiFetch('/api/admin/settings', { method: 'POST', body: JSON.stringify(form) }, token);
      onSaved('Operational settings updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save settings');
    }
  };

  return (
    <section className="adm-card">
      <h3>Constituency Office Settings</h3>
      <form className="adm-form" onSubmit={save}>
        <div className="adm-grid-2">
          <label>Office Address<input value={form.officeAddress} onChange={(e) => setForm({ ...form, officeAddress: e.target.value })} /></label>
          <label>Office Phone<input value={form.officePhone} onChange={(e) => setForm({ ...form, officePhone: e.target.value })} /></label>
          <label>Office Email<input type="email" value={form.officeEmail} onChange={(e) => setForm({ ...form, officeEmail: e.target.value })} /></label>
          <label>Office Hours<input value={form.officeHours} onChange={(e) => setForm({ ...form, officeHours: e.target.value })} /></label>
          <label>Google Maps Pin URL<input value={form.mapUrl} onChange={(e) => setForm({ ...form, mapUrl: e.target.value })} /></label>
          <label>Instagram URL<input value={form.instagramUrl} onChange={(e) => setForm({ ...form, instagramUrl: e.target.value })} /></label>
        </div>
        <label>Public Notice (optional)<textarea rows={2} value={form.publicNotice} onChange={(e) => setForm({ ...form, publicNotice: e.target.value })} /></label>
        <label className="adm-check">
          <input type="checkbox" checked={form.registrationEnabled} onChange={(e) => setForm({ ...form, registrationEnabled: e.target.checked })} />
          <span>Allow online Janata Darbar appointment registrations</span>
        </label>
        <button type="submit" className="adm-btn primary">Save Settings</button>
      </form>
    </section>
  );
};

/* ---------------- Google Authenticator Security Panel ---------------- */

const SecurityPanel: React.FC<{
  user: AdminUser;
  token: string;
  onUserUpdated: (user: AdminUser) => void;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ user, token, onUserUpdated, onSaved, onError }) => {
  const [setupSecret, setSetupSecret] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const isEnvAdmin = user.id === 'env-super-admin';

  const startSetup = async () => {
    setBusy(true);
    onError('');
    try {
      const res = await apiFetch<{ secret: string; otpauthUri: string }>(
        '/api/admin/totp/setup',
        { method: 'POST' },
        token,
      );
      setSetupSecret(res.secret);
      const dataUrl = await QRCode.toDataURL(res.otpauthUri, { width: 220, margin: 1 });
      setQrDataUrl(dataUrl);
      setRecoveryCodes([]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to start Google Authenticator setup');
    } finally {
      setBusy(false);
    }
  };

  const confirmEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError('');
    try {
      const res = await apiFetch<{ ok: boolean; user: AdminUser; recoveryCodes: string[] }>(
        '/api/admin/totp/enable',
        { method: 'POST', body: JSON.stringify({ code: verifyCode.trim() }) },
        token,
      );
      onUserUpdated(res.user);
      setRecoveryCodes(res.recoveryCodes || []);
      setSetupSecret('');
      setQrDataUrl('');
      setVerifyCode('');
      onSaved('Google Authenticator 2FA enabled. Save your recovery codes below.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Invalid 6-digit code');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError('');
    try {
      const res = await apiFetch<{ ok: boolean; user: AdminUser }>(
        '/api/admin/totp/disable',
        { method: 'POST', body: JSON.stringify({ code: disableCode.trim() }) },
        token,
      );
      onUserUpdated(res.user);
      setDisableCode('');
      setRecoveryCodes([]);
      onSaved('Google Authenticator 2FA disabled.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to disable 2FA');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <h3>Google Authenticator (Two-Factor Login)</h3>
        <p className="adm-muted">
          Status: <strong>{user.totpEnabled ? 'Enabled' : 'Not enabled'}</strong>
        </p>

        {isEnvAdmin ? (
          <p className="adm-muted">
            This session uses the environment-managed super admin account. To require Google
            Authenticator for this account, set <code>ADMIN_TOTP_SECRET</code> in your server
            environment variables (Base32 key).
          </p>
        ) : user.totpEnabled ? (
          <div className="adm-stack">
            <p>
              Every sign-in for <strong>{user.email}</strong> now requires a 6-digit code from the{' '}
              <strong>Google Authenticator</strong> app (or one of your one-time recovery codes).
            </p>
            <form className="adm-form" onSubmit={handleDisable}>
              <label>
                Enter current Authenticator or recovery code to disable 2FA
                <input
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  placeholder="123456 or XXXX-XXXX"
                  required
                />
              </label>
              <button type="submit" className="adm-btn danger" disabled={busy}>
                {busy ? 'Disabling...' : 'Disable Google Authenticator'}
              </button>
            </form>
          </div>
        ) : (
          <div className="adm-stack">
            {!setupSecret ? (
              <div>
                <p className="adm-muted">
                  Install <strong>Google Authenticator</strong> on your phone, then click the button
                  below to generate a QR code and link your admin account.
                </p>
                <button type="button" className="adm-btn primary" disabled={busy} onClick={startSetup}>
                  {busy ? 'Generating QR...' : 'Start Google Authenticator Setup'}
                </button>
              </div>
            ) : (
              <div className="adm-stack">
                <p>1. Open <strong>Google Authenticator</strong> → tap <strong>+</strong> → <strong>Scan a QR code</strong>:</p>
                {qrDataUrl && (
                  <div style={{ background: '#fff', padding: 12, borderRadius: 12, display: 'inline-block', width: 'fit-content', border: '1px solid #d5c6b0' }}>
                    <img src={qrDataUrl} alt="Google Authenticator QR Code" width={220} height={220} />
                  </div>
                )}
                <p className="adm-muted">
                  Manual setup key: <code style={{ fontWeight: 700, letterSpacing: '0.06em' }}>{setupSecret}</code>
                </p>
                <form className="adm-form" onSubmit={confirmEnable}>
                  <label>
                    2. Enter the 6-digit code shown in Google Authenticator
                    <input
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      placeholder="123456"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                    />
                  </label>
                  <button type="submit" className="adm-btn primary" disabled={busy}>
                    {busy ? 'Activating...' : 'Activate Google Authenticator'}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </section>

      {recoveryCodes.length > 0 && (
        <section className="adm-card">
          <h3>Save Your One-Time Recovery Codes</h3>
          <p className="adm-muted">
            Store these safely offline. Each code can be used once if you lose access to your phone.
            They will not be shown again.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, margin: '12px 0' }}>
            {recoveryCodes.map((c) => (
              <code key={c} style={{ padding: '8px 10px', background: '#f6eee2', borderRadius: 8, textAlign: 'center', fontWeight: 700 }}>
                {c}
              </code>
            ))}
          </div>
          <button
            type="button"
            className="adm-btn ghost small"
            onClick={() => {
              navigator.clipboard?.writeText(recoveryCodes.join('\n')).catch(() => {});
              onSaved('Recovery codes copied to clipboard.');
            }}
          >
            Copy All Codes
          </button>
        </section>
      )}
    </div>
  );
};

/* ---------------- System Health Panel ---------------- */

interface HealthPayload {
  api: string;
  database: string;
  storageMode: string;
  appointmentsService: string;
  complaintsService: string;
  trackingService: string;
  authentication: string;
  twoFactor: string;
  fileStorage: string;
  notificationProvider: string;
  otpProvider: string;
  sessionSecretConfigured: boolean;
  lastDbOperationAt: string | null;
  counts: { sessions: number; appointments: number; complaints: number; admins: number };
  version: string;
}

const HealthPanel: React.FC<{ token: string }> = ({ token }) => {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(() => {
    setErr('');
    apiFetch<HealthPayload>('/api/admin/health', {}, token)
      .then(setHealth)
      .catch((e) => setErr(e instanceof Error ? e.message : 'Unable to check system health'));
  }, [token]);

  useEffect(() => { load(); }, [load]);

  return (
    <section className="adm-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>System Health Diagnostics</h3>
        <button type="button" className="adm-btn ghost small" onClick={load}>↻ Check Again</button>
      </div>
      {err && <div className="adm-alert error">{err}</div>}
      {!health ? (
        <p className="adm-muted">Checking backend status...</p>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Service</th><th>Status</th></tr></thead>
            <tbody>
              <tr><td>API Server</td><td>{health.api}</td></tr>
              <tr><td>Database</td><td>{health.database}</td></tr>
              <tr><td>Storage Mode</td><td><code>{health.storageMode}</code></td></tr>
              <tr><td>Appointment Service</td><td>{health.appointmentsService}</td></tr>
              <tr><td>Complaint Service</td><td>{health.complaintsService}</td></tr>
              <tr><td>Tracking Service</td><td>{health.trackingService}</td></tr>
              <tr><td>Authentication</td><td>{health.authentication}</td></tr>
              <tr><td>Two-Factor Auth</td><td>{health.twoFactor}</td></tr>
              <tr><td>Session Signing Secret</td><td>{health.sessionSecretConfigured ? 'Configured' : 'Using ephemeral runtime key (set SESSION_SECRET)'}</td></tr>
              <tr><td>File Storage</td><td>{health.fileStorage}</td></tr>
              <tr><td>Notification Provider</td><td>{health.notificationProvider}</td></tr>
              <tr><td>OTP Provider</td><td>{health.otpProvider}</td></tr>
              <tr><td>Last Database Write</td><td>{health.lastDbOperationAt ? formatIstShort(health.lastDbOperationAt) : 'No writes since boot'}</td></tr>
              <tr><td>Record Counts</td><td>{health.counts.sessions} sessions · {health.counts.appointments} appointments · {health.counts.complaints} complaints · {health.counts.admins} admins</td></tr>
              <tr><td>Application Version</td><td>{health.version}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

/* ---------------- Audit Logs Panel ---------------- */

const AuditLogsPanel: React.FC<{ logs: AuditEntry[] }> = ({ logs }) => (
  <section className="adm-card">
    <h3>Recent Audit Logs ({logs.length})</h3>
    {logs.length === 0 ? (
      <p className="adm-muted">No audit events recorded yet.</p>
    ) : (
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Summary</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td><small>{formatIstShort(l.at)}</small></td>
                <td>{l.actorName} <small>({l.role})</small></td>
                <td><strong>{l.action}</strong></td>
                <td>{l.target}</td>
                <td>{l.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </section>
);
