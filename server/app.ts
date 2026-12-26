import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  addAudit,
  csvCell,
  formatTokenCode,
  generateOpaqueToken,
  generateReference,
  getStorageInfo,
  hashPassword,
  queueNotification,
  readDb,
  resolveAttachmentPath,
  sanitizeAdminUser,
  saveValidatedAttachment,
  timingSafeStringMatch,
  verifyPassword,
  withTransaction,
} from './store';
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  verifyTotpCode,
} from './totp';
import type {
  AdminRole,
  AppointmentStatus,
  AttachmentMeta,
  ComplaintStatus,
  DarbarSession,
  DarbarSessionPublic,
  LangCode,
  OfficeDatabase,
  PriorityLevel,
  SessionState,
} from './types';

const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour
const PENDING_MFA_TTL_MS = 5 * 60 * 1000; // 5 minutes
const EPHEMERAL_SECRET = randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) return envSecret;
  return EPHEMERAL_SECRET;
}

interface ActiveSession {
  userId: string;
  email: string;
  name: string;
  role: AdminRole;
  expiresAt: number;
}

interface PendingMfa {
  userId: string;
  email: string;
  name: string;
  role: AdminRole;
  isEnvAdmin: boolean;
  expiresAt: number;
}

const activeSessions = new Map<string, ActiveSession>();
const revokedTokenHashes = new Set<string>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function signToken(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySignedToken<T>(token: string): T | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function issueAdminToken(session: ActiveSession): string {
  const token = signToken({
    typ: 'adm',
    sub: session.userId,
    em: session.email,
    nm: session.name,
    rl: session.role,
    exp: session.expiresAt,
  });
  activeSessions.set(token, session);
  return token;
}

function resolveAdminToken(token: string): ActiveSession | null {
  if (!token || revokedTokenHashes.has(token)) return null;
  const cached = activeSessions.get(token);
  if (cached) {
    if (cached.expiresAt < Date.now()) {
      activeSessions.delete(token);
      return null;
    }
    return cached;
  }
  const signed = verifySignedToken<{
    typ?: string;
    sub?: string;
    em?: string;
    nm?: string;
    rl?: AdminRole;
    exp?: number;
  }>(token);
  if (!signed || signed.typ !== 'adm' || !signed.sub || !signed.rl || !signed.exp) return null;
  if (signed.exp < Date.now()) return null;
  return {
    userId: signed.sub,
    email: signed.em || '',
    name: signed.nm || 'Admin',
    role: signed.rl,
    expiresAt: signed.exp,
  };
}

let dispatching = false;
/** Start background notification webhook dispatcher (only for persistent Node server, never serverless). */
export function startNotificationDispatcher(): void {
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of activeSessions) {
      if (v.expiresAt < now) activeSessions.delete(k);
    }
    for (const [k, v] of rateBuckets) {
      if (v.resetAt < now) rateBuckets.delete(k);
    }
  }, 60_000).unref();

  setInterval(async () => {
    const notifyUrl = process.env.NOTIFY_URL;
    const notifyToken = process.env.NOTIFY_TOKEN;
    if (dispatching || !notifyUrl?.startsWith('https://') || !notifyToken) return;
    const candidate = readDb().notificationQueue.find(
      (q) => q.state === 'queued' && q.tries < 6 && q.dueAt <= Date.now(),
    );
    if (!candidate) return;
    dispatching = true;
    try {
      const resp = await fetch(notifyUrl, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${notifyToken}`,
          'Idempotency-Key': candidate.eventId,
        },
        body: JSON.stringify({
          id: candidate.id,
          eventId: candidate.eventId,
          ref: candidate.ref,
          status: candidate.status,
          phone: candidate.phone,
          lang: candidate.lang,
          token: candidate.token,
          at: candidate.sessionAt,
          venue: candidate.venue,
          tries: candidate.tries,
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await withTransaction((db) => {
        const row = db.notificationQueue.find((q) => q.id === candidate.id);
        if (row) {
          row.state = 'accepted';
          row.lastError = '';
          row.updatedAt = new Date().toISOString();
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Dispatch error';
      await withTransaction((db) => {
        const row = db.notificationQueue.find((q) => q.id === candidate.id);
        if (row) {
          row.tries += 1;
          row.lastError = msg.slice(0, 200);
          row.dueAt = Date.now() + 60_000 * 2 ** row.tries;
          row.state = row.tries >= 6 ? 'failed' : 'queued';
          row.updatedAt = new Date().toISOString();
        }
      });
    } finally {
      dispatching = false;
    }
  }, 5000).unref();
}

function getClientIp(req: Request): string {
  if (process.env.TRUST_PROXY === '1' || process.env.VERCEL === '1') {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
    const realIp = req.headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp) return realIp;
  }
  return req.socket.remoteAddress || 'unknown';
}

function checkRate(key: string, maxPerMin: number): void {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + 60_000 };
  if (bucket.resetAt < now) {
    bucket.count = 0;
    bucket.resetAt = now + 60_000;
  }
  bucket.count += 1;
  rateBuckets.set(key, bucket);
  if (bucket.count > maxPerMin) {
    throw Object.assign(new Error('Too many requests'), { statusCode: 429 });
  }
}

function reqStr(obj: Record<string, unknown>, key: string, max: number, min = 1): string {
  const val = obj[key];
  if (typeof val !== 'string') {
    throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
  }
  const trimmed = val.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
  }
  return trimmed;
}

function optStr(obj: Record<string, unknown>, key: string, max: number): string {
  const val = obj[key];
  if (val === undefined || val === null || val === '') return '';
  if (typeof val !== 'string') {
    throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
  }
  const trimmed = val.trim();
  if (trimmed.length > max) {
    throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
  }
  return trimmed;
}

function isValidHttpUrl(url: string): boolean {
  if (!url) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function validatePhone(phone: string): string {
  const clean = phone.replace(/\s+/g, '');
  if (!/^[6-9]\d{9}$/.test(clean)) {
    throw Object.assign(new Error('Enter a valid 10-digit Indian mobile number'), {
      statusCode: 400,
    });
  }
  return clean;
}

function validateLang(raw: unknown): LangCode {
  if (raw === 'hi' || raw === 'en') return raw;
  return 'mr';
}

const AVG_MINUTES_PER_TOKEN = 8;

function toPublicSession(db: OfficeDatabase, s: DarbarSession): DarbarSessionPublic & { nextTokenPreview: number } {
  const bookedCount = db.appointments.filter(
    (a) => a.sessionId === s.id && a.status !== 'Cancelled',
  ).length;
  const { seq, ...rest } = s;
  return {
    ...rest,
    bookedCount,
    available: Math.max(0, s.capacity - bookedCount),
    nextTokenPreview: seq + 1,
  };
}

function isWaitingStatus(status: AppointmentStatus): boolean {
  return status === 'Booked' || status === 'Checked in' || status === 'Waiting';
}

function isActiveStatus(status: AppointmentStatus): boolean {
  return status === 'Called' || status === 'In meeting';
}

function computeQueueMetrics(
  db: OfficeDatabase,
  appt: OfficeDatabase['appointments'][number],
) {
  const sessionAppts = db.appointments
    .filter((a) => a.sessionId === appt.sessionId && a.status !== 'Cancelled')
    .sort((a, b) => a.token - b.token);

  const nowServing = sessionAppts.find((a) => isActiveStatus(a.status)) ?? null;
  let aheadCount = 0;
  if (isWaitingStatus(appt.status)) {
    const activeAhead = nowServing && nowServing.token !== appt.token ? 1 : 0;
    const waitingAhead = sessionAppts.filter(
      (a) => isWaitingStatus(a.status) && a.token < appt.token,
    ).length;
    aheadCount = activeAhead + waitingAhead;
  }
  const estimatedWaitMins =
    appt.status === 'Completed' || appt.status === 'Cancelled' || appt.status === 'Absent'
      ? 0
      : isActiveStatus(appt.status)
        ? 0
        : aheadCount * AVG_MINUTES_PER_TOKEN;

  return {
    tokenCode: formatTokenCode(appt.token),
    nowServingToken: nowServing?.token ?? null,
    aheadCount,
    queuePosition: isActiveStatus(appt.status)
      ? 0
      : isWaitingStatus(appt.status)
        ? aheadCount + 1
        : null,
    estimatedWaitMins,
  };
}

function stripAppointmentForCitizen(db: OfficeDatabase, a: OfficeDatabase['appointments'][number]) {
  const session = db.darbarSessions.find((s) => s.id === a.sessionId);
  const metrics = computeQueueMetrics(db, a);
  return {
    type: 'appointment' as const,
    ref: a.ref,
    verifyToken: a.verifyToken,
    token: a.token,
    tokenCode: metrics.tokenCode,
    status: a.status,
    category: a.category,
    subject: a.subject,
    sessionId: a.sessionId,
    sessionTitle: session?.title ?? '',
    at: session?.at ?? '',
    endAt: session?.endAt ?? '',
    venue: session?.venue ?? '',
    address: session?.address ?? '',
    mapUrl: session?.mapUrl ?? '',
    aheadCount: metrics.aheadCount,
    queuePosition: metrics.queuePosition,
    estimatedWaitMins: metrics.estimatedWaitMins,
    nowServingToken: metrics.nowServingToken,
    updates: a.updates,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

function stripComplaintForCitizen(db: OfficeDatabase, c: OfficeDatabase['complaints'][number]) {
  const dept = db.departments.find((d) => d.id === c.departmentId);
  return {
    type: 'complaint' as const,
    ref: c.ref,
    status: c.status,
    category: c.category,
    subject: c.subject,
    area: c.area,
    departmentName: dept?.name ?? '',
    externalRef: c.externalRef,
    expectedDate: c.expectedDate,
    rating: c.rating,
    feedback: c.feedback,
    updates: c.updates,
    resolutionPhotos: c.resolutionPhotos.map((p) => ({
      id: p.id,
      filename: p.filename,
      mimeType: p.mimeType,
    })),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

const ROLE_WEIGHT: Record<AdminRole, number> = {
  viewer: 1,
  staff: 2,
  office_admin: 3,
  super_admin: 4,
};

interface AuthedRequest extends Request {
  admin?: ActiveSession;
  bearerToken?: string;
}

function requireRole(minRole: AdminRole) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const session = token ? resolveAdminToken(token) : null;
    if (!session || session.expiresAt < Date.now()) {
      res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      return;
    }
    if (session.userId !== 'env-super-admin') {
      const dbUser = readDb().adminUsers.find((u) => u.id === session.userId);
      if (!dbUser || !dbUser.active) {
        activeSessions.delete(token);
        revokedTokenHashes.add(token);
        res.status(401).json({ error: 'Session revoked', code: 'SESSION_REVOKED' });
        return;
      }
      session.role = dbUser.role;
    }
    if (ROLE_WEIGHT[session.role] < ROLE_WEIGHT[minRole]) {
      res.status(403).json({ error: 'Insufficient permissions', code: 'FORBIDDEN' });
      return;
    }
    req.admin = session;
    req.bearerToken = token;
    next();
  };
}

export function createApiApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  const allowedOrigins = new Set(
    [
      'https://ganesh-patil-gbp007.vercel.app',
      ...(process.env.ALLOWED_ORIGINS || '').split(','),
    ]
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const origin = req.headers.origin ? String(req.headers.origin).replace(/\/+$/, '') : '';
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS' && origin && allowedOrigins.has(origin)) {
      res.status(204).end();
      return;
    }
    next();
  });

  const api = express.Router();

  // ---- PUBLIC ENDPOINTS ----

  api.get('/health', (_req, res) => {
    const storage = getStorageInfo();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: storage.persistentConfigured ? 'ok' : 'degraded',
      service: 'gbp007-api',
      storageMode: storage.storageMode,
      timestamp: new Date().toISOString(),
    });
  });

  api.get('/public/settings', (_req, res) => {
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ...db.publicSettings,
      otpConfigured: Boolean(process.env.OTP_WEBHOOK_URL),
      notifyConfigured: Boolean(
        process.env.NOTIFY_URL?.startsWith('https://') && process.env.NOTIFY_TOKEN,
      ),
    });
  });

  api.get('/schedule', (_req, res) => {
    const db = readDb();
    const nowMs = Date.now();
    const sessions = db.darbarSessions
      .filter((s) => s.state !== 'Draft')
      .filter((s) => {
        const t = Date.parse(s.endAt || s.at);
        return s.state === 'Completed' ? false : Number.isFinite(t) && t >= nowMs - 3600_000;
      })
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .map((s) => toPublicSession(db, s));

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      sessions,
      registrationEnabled: db.publicSettings.registrationEnabled,
      otpConfigured: Boolean(process.env.OTP_WEBHOOK_URL),
    });
  });

  function buildDisplayPayload(db: OfficeDatabase) {
    const upcoming = db.darbarSessions
      .filter((s) => ['Open', 'Paused', 'Closed'].includes(s.state))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];

    if (!upcoming) {
      return {
        session: null,
        currentToken: null,
        currentTokenCode: null,
        currentStatus: null,
        nextToken: null,
        nextTokenCode: null,
        waitingCount: 0,
        checkedInCount: 0,
        completedCount: 0,
        totalBooked: 0,
        avgWaitMins: AVG_MINUTES_PER_TOKEN,
        upcomingTokens: [] as Array<{
          token: number;
          tokenCode: string;
          ref: string;
          category: string;
          status: string;
          verifyToken: string;
          aheadCount: number;
          estimatedWaitMins: number;
        }>,
      };
    }

    const appts = db.appointments
      .filter((a) => a.sessionId === upcoming.id && a.status !== 'Cancelled')
      .sort((a, b) => a.token - b.token);

    const active = appts.find((a) => isActiveStatus(a.status)) ?? null;
    const waitingList = appts.filter((a) => isWaitingStatus(a.status));
    const nextWaiting = waitingList[0] ?? null;
    const checkedInCount = appts.filter((a) => a.status === 'Checked in' || a.status === 'Waiting').length;
    const completedCount = appts.filter((a) => a.status === 'Completed').length;

    return {
      session: {
        id: upcoming.id,
        title: upcoming.title,
        at: upcoming.at,
        endAt: upcoming.endAt,
        venue: upcoming.venue,
        instructions: upcoming.instructions,
        state: upcoming.state,
        capacity: upcoming.capacity,
      },
      currentToken: active?.token ?? null,
      currentTokenCode: active ? formatTokenCode(active.token) : null,
      currentStatus: active?.status ?? null,
      nextToken: nextWaiting?.token ?? null,
      nextTokenCode: nextWaiting ? formatTokenCode(nextWaiting.token) : null,
      waitingCount: waitingList.length,
      checkedInCount,
      completedCount,
      totalBooked: appts.length,
      avgWaitMins: AVG_MINUTES_PER_TOKEN,
      upcomingTokens: waitingList.slice(0, 8).map((a) => {
        const m = computeQueueMetrics(db, a);
        return {
          token: a.token,
          tokenCode: m.tokenCode,
          ref: a.ref,
          category: a.category,
          status: a.status,
          verifyToken: a.verifyToken,
          aheadCount: m.aheadCount,
          estimatedWaitMins: m.estimatedWaitMins,
        };
      }),
    };
  }

  // Public display screen (zero citizen PII!)
  api.get('/display', (_req, res) => {
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildDisplayPayload(db));
  });

  // Public alias /api/queue matching standard contract
  api.get('/queue', (_req, res) => {
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildDisplayPayload(db));
  });

  // Public non-PII searchable token directory (token #, JD-001, ref, category, session/status filter)
  api.get('/tokens/search', (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:tokenSearch`, 60);
      const db = readDb();
      const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const qLower = rawQ.toLowerCase();
      const normalizedTokenQuery = qLower.replace(/^#/, '').replace(/^jd[-_\s]*/i, '').replace(/^0+/, '');
      const isNumericQuery = /^\d+$/.test(normalizedTokenQuery) && rawQ.length <= 10;
      const sessionFilter = req.query.sessionId ? Number(req.query.sessionId) : 0;
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : 'all';

      const publicSessions = db.darbarSessions
        .filter((s) => s.state !== 'Draft')
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      const sessionMap = new Map(publicSessions.map((s) => [s.id, s]));

      const allItems = db.appointments
        .filter((a) => sessionMap.has(a.sessionId))
        .filter((a) => !sessionFilter || a.sessionId === sessionFilter)
        .filter((a) => {
          if (statusFilter === 'waiting') return isWaitingStatus(a.status);
          if (statusFilter === 'active') return isActiveStatus(a.status);
          if (statusFilter === 'completed') return a.status === 'Completed';
          if (statusFilter === 'cancelled') return a.status === 'Cancelled' || a.status === 'Absent';
          return true;
        })
        .map((a) => {
          const s = sessionMap.get(a.sessionId)!;
          const m = computeQueueMetrics(db, a);
          return {
            ref: a.ref,
            token: a.token,
            tokenCode: m.tokenCode,
            verifyToken: a.verifyToken,
            status: a.status,
            category: a.category,
            sessionId: a.sessionId,
            sessionTitle: s.title,
            at: s.at,
            endAt: s.endAt,
            venue: s.venue,
            address: s.address,
            mapUrl: s.mapUrl,
            aheadCount: m.aheadCount,
            queuePosition: m.queuePosition,
            estimatedWaitMins: m.estimatedWaitMins,
            nowServingToken: m.nowServingToken,
            createdAt: a.createdAt,
            updatedAt: a.updatedAt,
          };
        })
        .filter((item) => {
          if (!qLower) return true;
          const tokenStr = String(item.token);
          if (isNumericQuery && (tokenStr === normalizedTokenQuery || item.tokenCode.toLowerCase().includes(normalizedTokenQuery))) {
            return true;
          }
          return (
            item.tokenCode.toLowerCase().includes(qLower) ||
            `#${tokenStr}`.includes(qLower) ||
            item.ref.toLowerCase().includes(qLower) ||
            item.category.toLowerCase().includes(qLower) ||
            item.sessionTitle.toLowerCase().includes(qLower) ||
            item.venue.toLowerCase().includes(qLower) ||
            item.status.toLowerCase().includes(qLower)
          );
        })
        .sort((a, b) => {
          const activeRank = (st: string) =>
            st === 'In meeting' ? 0 : st === 'Called' ? 1 : st === 'Waiting' || st === 'Checked in' ? 2 : st === 'Booked' ? 3 : 4;
          const diff = activeRank(a.status) - activeRank(b.status);
          if (diff !== 0) return diff;
          if (a.sessionId !== b.sessionId) return Date.parse(a.at) - Date.parse(b.at);
          return a.token - b.token;
        });

      const scoped = db.appointments.filter(
        (a) => sessionMap.has(a.sessionId) && (!sessionFilter || a.sessionId === sessionFilter),
      );
      const activeItem = scoped.find((a) => isActiveStatus(a.status as AppointmentStatus));
      const waitingItems = scoped
        .filter((a) => isWaitingStatus(a.status as AppointmentStatus))
        .sort((a, b) => a.token - b.token);

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        tokens: allItems.slice(0, 100),
        totalMatches: allItems.length,
        sessions: publicSessions.map((s) => ({
          id: s.id,
          title: s.title,
          at: s.at,
          state: s.state,
          venue: s.venue,
        })),
        summary: {
          totalBooked: scoped.filter((a) => a.status !== 'Cancelled').length,
          nowServingToken: activeItem?.token ?? null,
          nowServingCode: activeItem ? formatTokenCode(activeItem.token) : null,
          nextToken: waitingItems[0]?.token ?? null,
          nextTokenCode: waitingItems[0] ? formatTokenCode(waitingItems[0].token) : null,
          waitingCount: waitingItems.length,
          completedCount: scoped.filter((a) => a.status === 'Completed').length,
        },
      });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Unable to search tokens' });
    }
  });

  // Public opaque QR verification (minimum non-PII confirmation + live queue status)
  api.get('/verify/:token', (req, res) => {
    const verifyToken = String(req.params.token || '');
    if (!/^[a-f0-9]{24,64}$/.test(verifyToken)) {
      res.status(404).json({ valid: false });
      return;
    }
    const db = readDb();
    const appt = db.appointments.find((a) => a.verifyToken === verifyToken);
    if (!appt) {
      res.status(404).json({ valid: false });
      return;
    }
    const session = db.darbarSessions.find((s) => s.id === appt.sessionId);
    const metrics = computeQueueMetrics(db, appt);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      valid: true,
      ref: appt.ref,
      token: appt.token,
      tokenCode: metrics.tokenCode,
      status: appt.status,
      category: appt.category,
      sessionTitle: session?.title ?? '',
      at: session?.at ?? '',
      endAt: session?.endAt ?? '',
      venue: session?.venue ?? '',
      address: session?.address ?? '',
      mapUrl: session?.mapUrl ?? '',
      aheadCount: metrics.aheadCount,
      queuePosition: metrics.queuePosition,
      estimatedWaitMins: metrics.estimatedWaitMins,
      nowServingToken: metrics.nowServingToken,
      updatedAt: appt.updatedAt,
      updates: appt.updates.map((u) => ({ at: u.at, status: u.status })),
    });
  });

  // Book appointment (atomic serialized transaction prevents overbooking)
  api.post('/appointments', async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:appointments`, 15);
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (b.consent !== true) {
        res.status(400).json({ error: 'Consent is required' });
        return;
      }
      const sessionId = Number(b.sessionId);
      if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
        res.status(400).json({ error: 'Select a valid session' });
        return;
      }
      const name = reqStr(b, 'name', 90);
      const phone = validatePhone(reqStr(b, 'phone', 16));
      const email = optStr(b, 'email', 120);
      const area = reqStr(b, 'area', 160);
      const ward = optStr(b, 'ward', 20);
      const category = reqStr(b, 'category', 80);
      const subject = reqStr(b, 'subject', 140);
      const issue = reqStr(b, 'issue', 2000);
      const lang = validateLang(b.lang);
      const notifyConsent = Boolean(b.notifyConsent);
      const idempotencyKey = optStr(b, 'idempotencyKey', 80);

      const savedAttachments: AttachmentMeta[] = [];
      if (b.attachment && typeof b.attachment === 'object') {
        const meta = saveValidatedAttachment(
          b.attachment as { name?: unknown; mimeType?: unknown; dataBase64?: unknown },
          'evidence',
        );
        if (meta) savedAttachments.push(meta);
      }

      const result = await withTransaction((db) => {
        if (!db.publicSettings.registrationEnabled) {
          throw Object.assign(new Error('Registrations are currently paused'), {
            statusCode: 409,
          });
        }
        if (idempotencyKey) {
          const existingIdem = db.appointments.find(
            (a) => a.idempotencyKey === idempotencyKey,
          );
          if (existingIdem) {
            return stripAppointmentForCitizen(db, existingIdem);
          }
        }
        const session = db.darbarSessions.find((s) => s.id === sessionId);
        if (!session || session.state !== 'Open') {
          throw Object.assign(new Error('Session is not open for booking'), {
            statusCode: 409,
          });
        }
        const nowMs = Date.now();
        if (Date.parse(session.endAt || session.at) < nowMs) {
          throw Object.assign(new Error('Session has already passed'), {
            statusCode: 409,
          });
        }
        if (session.regOpensAt && Date.parse(session.regOpensAt) > nowMs) {
          throw Object.assign(new Error('Registration has not opened yet'), {
            statusCode: 409,
          });
        }
        if (session.regClosesAt && Date.parse(session.regClosesAt) < nowMs) {
          throw Object.assign(new Error('Registration has closed'), {
            statusCode: 409,
          });
        }
        const activeCount = db.appointments.filter(
          (a) => a.sessionId === sessionId && a.status !== 'Cancelled',
        ).length;
        if (activeCount >= session.capacity) {
          throw Object.assign(new Error('Session is full'), { statusCode: 409 });
        }
        const duplicate = db.appointments.find(
          (a) =>
            a.sessionId === sessionId &&
            a.phone === phone &&
            a.status !== 'Cancelled',
        );
        if (duplicate) {
          throw Object.assign(
            new Error('An active booking already exists for this mobile number and session'),
            { statusCode: 409 },
          );
        }

        const ts = new Date().toISOString();
        const ref = generateReference('JD', db.nextAppointmentNum++);
        session.seq += 1;
        session.updatedAt = ts;
        const appt = {
          id: `apt-${generateOpaqueToken(8)}`,
          ref,
          verifyToken: generateOpaqueToken(16),
          sessionId,
          token: session.seq,
          name,
          phone,
          email,
          area,
          ward,
          category,
          subject,
          issue,
          lang,
          status: 'Booked' as AppointmentStatus,
          assignedOfficer: '',
          consent: true,
          notifyConsent,
          idempotencyKey: idempotencyKey || undefined,
          updates: [{ at: ts, status: 'Booked', note: '' }],
          internalNotes: [],
          attachments: savedAttachments,
          createdAt: ts,
          updatedAt: ts,
        };
        db.appointments.unshift(appt);
        queueNotification(db, {
          ref,
          status: 'Booked',
          phone,
          lang,
          token: appt.token,
          sessionAt: session.at,
          venue: session.venue,
          notifyConsent,
        });
        return stripAppointmentForCitizen(db, appt);
      });

      res.status(201).json(result);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Register independent complaint
  api.post('/complaints', async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:complaints`, 15);
      const b = (req.body ?? {}) as Record<string, unknown>;
      if (b.consent !== true) {
        res.status(400).json({ error: 'Consent is required' });
        return;
      }
      const name = reqStr(b, 'name', 90);
      const phone = validatePhone(reqStr(b, 'phone', 16));
      const category = reqStr(b, 'category', 80);
      const subject = reqStr(b, 'subject', 140);
      const issue = reqStr(b, 'issue', 2400);
      const area = reqStr(b, 'area', 160);
      const location = reqStr(b, 'location', 260);
      const landmark = optStr(b, 'landmark', 160);
      const latLng = optStr(b, 'latLng', 60);
      const municipalRef = optStr(b, 'municipalRef', 60);
      const lang = validateLang(b.lang);
      const notifyConsent = Boolean(b.notifyConsent);
      const idempotencyKey = optStr(b, 'idempotencyKey', 80);

      const rawAttachments = Array.isArray(b.attachments) ? b.attachments.slice(0, 6) : [];
      const savedAttachments: AttachmentMeta[] = [];
      for (const raw of rawAttachments) {
        if (raw && typeof raw === 'object') {
          const meta = saveValidatedAttachment(
            raw as { name?: unknown; mimeType?: unknown; dataBase64?: unknown },
            'evidence',
          );
          if (meta) savedAttachments.push(meta);
        }
      }

      const result = await withTransaction((db) => {
        if (idempotencyKey) {
          const existingIdem = db.complaints.find(
            (c) => c.idempotencyKey === idempotencyKey,
          );
          if (existingIdem) {
            return stripComplaintForCitizen(db, existingIdem);
          }
        }
        const ts = new Date().toISOString();
        const ref = generateReference('GR', db.nextComplaintNum++);
        const record = {
          id: `cmp-${generateOpaqueToken(8)}`,
          ref,
          name,
          phone,
          category,
          subject,
          issue,
          area,
          location,
          landmark,
          latLng,
          municipalRef,
          externalRef: '',
          lang,
          status: 'Received' as ComplaintStatus,
          priority: 'Normal' as PriorityLevel,
          departmentId: '',
          assignedStaffId: '',
          expectedDate: '',
          followUpDate: '',
          rating: null,
          feedback: '',
          consent: true,
          notifyConsent,
          idempotencyKey: idempotencyKey || undefined,
          updates: [{ at: ts, status: 'Received', note: '' }],
          internalNotes: [],
          attachments: savedAttachments,
          resolutionPhotos: [],
          createdAt: ts,
          updatedAt: ts,
        };
        db.complaints.unshift(record);
        queueNotification(db, {
          ref,
          status: 'Received',
          phone,
          lang,
          token: null,
          sessionAt: null,
          venue: null,
          notifyConsent,
        });
        return stripComplaintForCitizen(db, record);
      });

      res.status(201).json(result);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Track single record (requires matching reference + mobile number)
  api.post('/track', (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:track`, 30);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const ref = reqStr(b, 'ref', 40).toUpperCase();
      const phone = validatePhone(reqStr(b, 'phone', 16));
      const db = readDb();

      const appt = db.appointments.find((a) => a.ref === ref && a.phone === phone);
      if (appt) {
        res.json(stripAppointmentForCitizen(db, appt));
        return;
      }
      const cmp = db.complaints.find((c) => c.ref === ref && c.phone === phone);
      if (cmp) {
        res.json(stripComplaintForCitizen(db, cmp));
        return;
      }
      res.status(404).json({ error: 'Record not found. Check reference ID and mobile number.' });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Cancel citizen appointment (transactional capacity release)
  api.post('/appointments/cancel', async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:cancel`, 20);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const ref = reqStr(b, 'ref', 40).toUpperCase();
      const phone = validatePhone(reqStr(b, 'phone', 16));
      const updated = await withTransaction((db) => {
        const appt = db.appointments.find((a) => a.ref === ref && a.phone === phone);
        if (!appt) {
          throw Object.assign(new Error('Appointment not found'), { statusCode: 404 });
        }
        const session = db.darbarSessions.find((s) => s.id === appt.sessionId);
        if (appt.status === 'Cancelled' || appt.status === 'Completed') {
          throw Object.assign(new Error('Appointment can no longer be cancelled'), {
            statusCode: 409,
          });
        }
        if (session && Date.parse(session.endAt || session.at) < Date.now()) {
          throw Object.assign(new Error('Session has already passed'), { statusCode: 409 });
        }
        const ts = new Date().toISOString();
        appt.status = 'Cancelled';
        appt.updatedAt = ts;
        appt.updates.push({ at: ts, status: 'Cancelled', note: '' });
        queueNotification(db, {
          ref: appt.ref,
          status: 'Cancelled',
          phone: appt.phone,
          lang: appt.lang,
          token: appt.token,
          sessionAt: session?.at ?? null,
          venue: session?.venue ?? null,
          notifyConsent: appt.notifyConsent,
        });
        return stripAppointmentForCitizen(db, appt);
      });
      res.json(updated);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Citizen complaint action: add info, confirm resolution, reopen, or rate/feedback
  api.post('/complaints/action', async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:cmpaction`, 20);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const ref = reqStr(b, 'ref', 40).toUpperCase();
      const phone = validatePhone(reqStr(b, 'phone', 16));
      const action = reqStr(b, 'action', 30);

      const updated = await withTransaction((db) => {
        const cmp = db.complaints.find((c) => c.ref === ref && c.phone === phone);
        if (!cmp) {
          throw Object.assign(new Error('Complaint not found'), { statusCode: 404 });
        }
        const ts = new Date().toISOString();
        if (action === 'reopen') {
          const note = reqStr(b, 'note', 500);
          cmp.status = 'Reopened';
          cmp.updates.push({ at: ts, status: 'Reopened', note });
          queueNotification(db, {
            ref: cmp.ref,
            status: 'Reopened',
            phone: cmp.phone,
            lang: cmp.lang,
            token: null,
            sessionAt: null,
            venue: null,
            notifyConsent: cmp.notifyConsent,
          });
        } else if (action === 'confirm') {
          cmp.status = 'Closed';
          cmp.updates.push({
            at: ts,
            status: 'Closed',
            note: optStr(b, 'note', 300) || 'Confirmed resolved by citizen.',
          });
        } else if (action === 'info') {
          const note = reqStr(b, 'note', 600);
          cmp.updates.push({ at: ts, status: cmp.status, note });
        } else if (action === 'feedback') {
          const rating = Number(b.rating);
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            throw Object.assign(new Error('Rating must be 1 to 5'), { statusCode: 400 });
          }
          cmp.rating = rating;
          cmp.feedback = optStr(b, 'feedback', 500);
        } else {
          throw Object.assign(new Error('Invalid action'), { statusCode: 400 });
        }
        cmp.updatedAt = ts;
        return stripComplaintForCitizen(db, cmp);
      });
      res.json(updated);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Citizen resolution photo download (requires ref + phone query)
  api.post('/citizen/photo', (req, res) => {
    try {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const ref = reqStr(b, 'ref', 40).toUpperCase();
      const phone = validatePhone(reqStr(b, 'phone', 16));
      const filename = reqStr(b, 'filename', 80);
      const db = readDb();
      const cmp = db.complaints.find((c) => c.ref === ref && c.phone === phone);
      if (!cmp) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const match = cmp.resolutionPhotos.find((p) => p.filename === filename);
      if (!match) {
        res.status(404).json({ error: 'Photo not found' });
        return;
      }
      const fullPath = resolveAttachmentPath(match.filename);
      if (!fullPath) {
        res.status(404).json({ error: 'File unavailable' });
        return;
      }
      res.setHeader('Content-Type', match.mimeType);
      res.send(fs.readFileSync(fullPath));
    } catch {
      res.status(400).json({ error: 'Invalid request' });
    }
  });

  // ---- ADMIN AUTH ----

  api.get('/admin/auth-state', (_req, res) => {
    const db = readDb();
    const envConfigured = Boolean(
      process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      setupRequired: !envConfigured && db.adminUsers.length === 0,
      envPasswordConfigured: envConfigured,
    });
  });

  // One-time first-run setup when ADMIN_PASSWORD env is not set and no admin exists yet
  api.post('/admin/bootstrap', async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:bootstrap`, 5);
      if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8) {
        res.status(409).json({ error: 'Admin password is already managed by environment.' });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const name = reqStr(b, 'name', 80);
      const email = reqStr(b, 'email', 120).toLowerCase();
      const password = reqStr(b, 'password', 256, 12);

      const created = await withTransaction((db) => {
        if (db.adminUsers.length > 0) {
          throw Object.assign(new Error('Setup already completed'), { statusCode: 409 });
        }
        const ts = new Date().toISOString();
        const user = {
          id: `usr-${generateOpaqueToken(6)}`,
          email,
          name,
          role: 'super_admin' as AdminRole,
          passwordHash: hashPassword(password),
          active: true,
          createdAt: ts,
          updatedAt: ts,
        };
        db.adminUsers.push(user);
        addAudit(db, user, 'BOOTSTRAP', user.email, 'Initialized first super administrator');
        return user;
      });

      const token = issueAdminToken({
        userId: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
        expiresAt: Date.now() + SESSION_TTL_MS,
      });
      res.status(201).json({
        token,
        user: sanitizeAdminUser(created),
        totpSetupRecommended: true,
      });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  api.post('/admin/login', (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:login`, 10);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const email = optStr(b, 'email', 120).toLowerCase();
      const password = reqStr(b, 'password', 256);

      // Configured process.env.ADMIN_PASSWORD always grants super_admin access
      const envPw = process.env.ADMIN_PASSWORD;
      const envTotpSecret = (process.env.ADMIN_TOTP_SECRET || '').trim();
      if (envPw && envPw.length >= 8 && timingSafeStringMatch(password, envPw)) {
        const sessionBase: ActiveSession = {
          userId: 'env-super-admin',
          email: email || 'admin@gbp007.office',
          name: 'Office Super Admin',
          role: 'super_admin',
          expiresAt: Date.now() + SESSION_TTL_MS,
        };
        if (envTotpSecret) {
          const pendingToken = signToken({
            typ: 'mfa',
            userId: sessionBase.userId,
            email: sessionBase.email,
            name: sessionBase.name,
            role: sessionBase.role,
            isEnvAdmin: true,
            expiresAt: Date.now() + PENDING_MFA_TTL_MS,
          } satisfies PendingMfa & { typ: 'mfa' });
          res.json({
            mfaRequired: true,
            pendingToken,
            email: sessionBase.email,
          });
          return;
        }
        const token = issueAdminToken(sessionBase);
        res.json({
          token,
          user: {
            id: sessionBase.userId,
            email: sessionBase.email,
            name: sessionBase.name,
            role: sessionBase.role,
            active: true,
            totpEnabled: false,
          },
        });
        return;
      }

      const db = readDb();
      const user = db.adminUsers.find(
        (u) => u.active && (email ? u.email === email : true),
      );
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid credentials', code: 'INVALID_CREDENTIALS' });
        return;
      }

      if (user.totpEnabled && user.totpSecret) {
        const pendingToken = signToken({
          typ: 'mfa',
          userId: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          isEnvAdmin: false,
          expiresAt: Date.now() + PENDING_MFA_TTL_MS,
        } satisfies PendingMfa & { typ: 'mfa' });
        res.json({
          mfaRequired: true,
          pendingToken,
          email: user.email,
        });
        return;
      }

      const token = issueAdminToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        expiresAt: Date.now() + SESSION_TTL_MS,
      });
      res.json({ token, user: sanitizeAdminUser(user) });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Step 2: Verify Google Authenticator 6-digit TOTP code (or one-time recovery code)
  api.post('/admin/login/verify-totp', async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:mfa`, 10);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const pendingToken = reqStr(b, 'pendingToken', 1000);
      const code = reqStr(b, 'code', 32);

      const pending = verifySignedToken<PendingMfa & { typ?: string }>(pendingToken);
      if (!pending || pending.typ !== 'mfa' || pending.expiresAt < Date.now()) {
        res.status(401).json({
          error: 'Verification session expired. Please sign in again.',
          code: 'MFA_EXPIRED',
        });
        return;
      }

      if (pending.isEnvAdmin) {
        const envTotpSecret = (process.env.ADMIN_TOTP_SECRET || '').trim();
        if (!envTotpSecret || !verifyTotpCode(envTotpSecret, code).valid) {
          res.status(401).json({
            error: 'Invalid Google Authenticator code',
            code: 'INVALID_TOTP',
          });
          return;
        }
        const session: ActiveSession = {
          userId: pending.userId,
          email: pending.email,
          name: pending.name,
          role: pending.role,
          expiresAt: Date.now() + SESSION_TTL_MS,
        };
        const token = issueAdminToken(session);
        res.json({
          token,
          user: {
            id: session.userId,
            email: session.email,
            name: session.name,
            role: session.role,
            active: true,
            totpEnabled: true,
          },
        });
        return;
      }

      const verifiedUser = await withTransaction((db) => {
        const user = db.adminUsers.find((u) => u.id === pending.userId && u.active);
        if (!user || !user.totpSecret || !user.totpEnabled) {
          throw Object.assign(new Error('Two-factor authentication unavailable'), {
            statusCode: 401,
          });
        }

        const isSixDigits = /^\d{6}$/.test(code.replace(/\s+/g, ''));
        if (isSixDigits) {
          const check = verifyTotpCode(user.totpSecret, code, {
            lastUsedStep: user.totpLastStep,
          });
          if (!check.valid || check.matchedStep === null) {
            throw Object.assign(new Error('Invalid or already-used Authenticator code'), {
              statusCode: 401,
            });
          }
          user.totpLastStep = check.matchedStep;
          user.updatedAt = new Date().toISOString();
          addAudit(db, user, 'LOGIN_TOTP', user.email, 'Signed in with Google Authenticator');
          return sanitizeAdminUser(user);
        }

        // Fallback: one-time recovery code
        const norm = normalizeRecoveryCode(code);
        const hashes = user.recoveryCodeHashes || [];
        const matchIdx = hashes.findIndex((h) => verifyPassword(norm, h));
        if (norm.length !== 8 || matchIdx < 0) {
          throw Object.assign(new Error('Invalid Authenticator or recovery code'), {
            statusCode: 401,
          });
        }
        hashes.splice(matchIdx, 1);
        user.recoveryCodeHashes = hashes;
        user.updatedAt = new Date().toISOString();
        addAudit(
          db,
          user,
          'LOGIN_RECOVERY',
          user.email,
          `Signed in with recovery code (${hashes.length} remaining)`,
        );
        return sanitizeAdminUser(user);
      });

      const token = issueAdminToken({
        userId: verifiedUser.id,
        email: verifiedUser.email,
        name: verifiedUser.name,
        role: verifiedUser.role,
        expiresAt: Date.now() + SESSION_TTL_MS,
      });
      res.json({ token, user: verifiedUser });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Verification failed' });
    }
  });

  // Enroll Google Authenticator (requires active admin session)
  api.post('/admin/totp/setup', requireRole('viewer'), async (req: AuthedRequest, res) => {
    try {
      if (req.admin!.userId === 'env-super-admin') {
        res.status(400).json({
          error: 'Set ADMIN_TOTP_SECRET in server environment for the env super admin.',
        });
        return;
      }
      const secret = generateTotpSecret(20);
      const otpauthUri = await withTransaction((db) => {
        const user = db.adminUsers.find((u) => u.id === req.admin!.userId && u.active);
        if (!user) throw Object.assign(new Error('Account not found'), { statusCode: 404 });
        if (user.totpEnabled) {
          throw Object.assign(
            new Error('Google Authenticator is already enabled. Disable it first to reset.'),
            { statusCode: 409 },
          );
        }
        user.totpSecret = secret;
        user.totpEnabled = false;
        user.updatedAt = new Date().toISOString();
        return buildOtpAuthUri(secret, user.email, 'GBP007');
      });
      res.json({ secret, otpauthUri });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Unable to start 2FA setup' });
    }
  });

  // Confirm 6-digit code from Google Authenticator to activate 2FA & return recovery codes once
  api.post('/admin/totp/enable', requireRole('viewer'), async (req: AuthedRequest, res) => {
    try {
      if (req.admin!.userId === 'env-super-admin') {
        res.status(400).json({ error: 'Managed by environment ADMIN_TOTP_SECRET.' });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const code = reqStr(b, 'code', 16);
      const recoveryCodes = generateRecoveryCodes(8);

      const updatedUser = await withTransaction((db) => {
        const user = db.adminUsers.find((u) => u.id === req.admin!.userId && u.active);
        if (!user || !user.totpSecret) {
          throw Object.assign(new Error('Start Google Authenticator setup first.'), {
            statusCode: 400,
          });
        }
        const check = verifyTotpCode(user.totpSecret, code);
        if (!check.valid || check.matchedStep === null) {
          throw Object.assign(new Error('Invalid 6-digit Google Authenticator code.'), {
            statusCode: 400,
          });
        }
        user.totpEnabled = true;
        user.totpLastStep = check.matchedStep;
        user.recoveryCodeHashes = recoveryCodes.map((c) => hashPassword(normalizeRecoveryCode(c)));
        user.updatedAt = new Date().toISOString();
        addAudit(db, user, 'TOTP_ENABLED', user.email, 'Enabled Google Authenticator 2FA');
        return sanitizeAdminUser(user);
      });

      res.json({ ok: true, user: updatedUser, recoveryCodes });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Unable to enable 2FA' });
    }
  });

  api.post('/admin/totp/disable', requireRole('viewer'), async (req: AuthedRequest, res) => {
    try {
      if (req.admin!.userId === 'env-super-admin') {
        res.status(400).json({ error: 'Remove ADMIN_TOTP_SECRET in environment to disable.' });
        return;
      }
      const b = (req.body ?? {}) as Record<string, unknown>;
      const code = reqStr(b, 'code', 32);

      const updatedUser = await withTransaction((db) => {
        const user = db.adminUsers.find((u) => u.id === req.admin!.userId && u.active);
        if (!user || !user.totpEnabled || !user.totpSecret) {
          throw Object.assign(new Error('Two-factor authentication is not enabled.'), {
            statusCode: 400,
          });
        }
        const validTotp = verifyTotpCode(user.totpSecret, code).valid;
        const norm = normalizeRecoveryCode(code);
        const validRecovery =
          norm.length === 8 &&
          (user.recoveryCodeHashes || []).some((h) => verifyPassword(norm, h));
        if (!validTotp && !validRecovery) {
          throw Object.assign(new Error('Enter a valid Authenticator or recovery code.'), {
            statusCode: 401,
          });
        }
        user.totpEnabled = false;
        user.totpSecret = undefined;
        user.totpLastStep = undefined;
        user.recoveryCodeHashes = [];
        user.updatedAt = new Date().toISOString();
        addAudit(db, user, 'TOTP_DISABLED', user.email, 'Disabled Google Authenticator 2FA');
        return sanitizeAdminUser(user);
      });

      res.json({ ok: true, user: updatedUser });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Unable to disable 2FA' });
    }
  });

  api.get('/admin/session', requireRole('viewer'), (req: AuthedRequest, res) => {
    const db = readDb();
    const dbUser = db.adminUsers.find((u) => u.id === req.admin!.userId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      authenticated: true,
      user: dbUser
        ? sanitizeAdminUser(dbUser)
        : {
            id: req.admin!.userId,
            email: req.admin!.email,
            name: req.admin!.name,
            role: req.admin!.role,
            active: true,
            totpEnabled: Boolean(process.env.ADMIN_TOTP_SECRET),
          },
      expiresAt: req.admin!.expiresAt,
    });
  });

  api.get('/admin/health', requireRole('viewer'), (_req: AuthedRequest, res) => {
    const storage = getStorageInfo();
    const db = readDb();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      api: 'Operational',
      database: storage.persistentConfigured
        ? storage.firebaseEnvConfigured
          ? 'Configuration present (Firestore env vars set)'
          : 'Operational (Persistent local disk)'
        : 'Degraded (Ephemeral /tmp — configure persistent DB)',
      storageMode: storage.storageMode,
      appointmentsService: 'Operational',
      complaintsService: 'Operational',
      trackingService: 'Operational',
      authentication: 'Operational',
      twoFactor: 'Google Authenticator (TOTP RFC 6238)',
      fileStorage: storage.isServerless ? 'Configuration required (ephemeral /tmp)' : 'Operational',
      notificationProvider:
        process.env.NOTIFY_URL?.startsWith('https://') && process.env.NOTIFY_TOKEN
          ? 'Operational'
          : 'Configuration required',
      otpProvider: process.env.OTP_WEBHOOK_URL ? 'Operational' : 'Configuration required',
      sessionSecretConfigured: Boolean(
        process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16,
      ),
      lastDbOperationAt: storage.lastDbOperationAt,
      counts: {
        sessions: db.darbarSessions.length,
        appointments: db.appointments.length,
        complaints: db.complaints.length,
        admins: db.adminUsers.length,
      },
      version: '6.1.0',
    });
  });

  api.post('/admin/logout', requireRole('viewer'), (req: AuthedRequest, res) => {
    if (req.bearerToken) {
      activeSessions.delete(req.bearerToken);
      revokedTokenHashes.add(req.bearerToken);
    }
    res.json({ ok: true });
  });

  api.get('/admin/overview', requireRole('viewer'), (_req: AuthedRequest, res) => {
    const db = readDb();
    const now = Date.now();
    const sessions = db.darbarSessions.map((s) => toPublicSession(db, s));
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      sessions,
      appointments: db.appointments,
      complaints: db.complaints,
      departments: db.departments,
      notifications: db.notificationQueue.slice(0, 200),
      auditLogs: db.auditLogs.slice(0, 200),
      team: db.adminUsers.map(sanitizeAdminUser),
      settings: db.publicSettings,
      integrations: {
        otpConfigured: Boolean(process.env.OTP_WEBHOOK_URL),
        notifyConfigured: Boolean(
          process.env.NOTIFY_URL?.startsWith('https://') && process.env.NOTIFY_TOKEN,
        ),
        envPasswordConfigured: Boolean(
          process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8,
        ),
        serverTimeMs: now,
      },
    });
  });

  // Protected attachment view
  api.get('/admin/attachment/:filename', requireRole('viewer'), (req: AuthedRequest, res) => {
    const fullPath = resolveAttachmentPath(String(req.params.filename || ''));
    if (!fullPath) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.pdf': 'application/pdf',
    };
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.send(fs.readFileSync(fullPath));
  });

  // Create / Edit Darbar Session
  api.post('/admin/sessions', requireRole('office_admin'), async (req: AuthedRequest, res) => {
    try {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const id = b.id ? Number(b.id) : 0;
      const title = reqStr(b, 'title', 140);
      const atDate = new Date(reqStr(b, 'at', 40));
      const endDate = b.endAt
        ? new Date(reqStr(b, 'endAt', 40))
        : new Date(atDate.getTime() + 3 * 3600_000);
      if (!Number.isFinite(atDate.getTime()) || !Number.isFinite(endDate.getTime())) {
        res.status(400).json({ error: 'Invalid date/time' });
        return;
      }
      const venue = reqStr(b, 'venue', 180);
      const address = optStr(b, 'address', 300);
      const mapUrl = optStr(b, 'mapUrl', 400);
      if (!isValidHttpUrl(mapUrl)) {
        res.status(400).json({ error: 'Invalid map URL' });
        return;
      }
      const capacity = Number(b.capacity);
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 5000) {
        res.status(400).json({ error: 'Capacity must be 1–5000' });
        return;
      }
      const state = (
        ['Draft', 'Open', 'Paused', 'Closed', 'Postponed', 'Cancelled', 'Completed'].includes(
          String(b.state),
        )
          ? String(b.state)
          : 'Draft'
      ) as SessionState;
      const regOpensAt = optStr(b, 'regOpensAt', 40);
      const regClosesAt = optStr(b, 'regClosesAt', 40);
      const instructions = optStr(b, 'instructions', 800);

      const saved = await withTransaction((db) => {
        const ts = new Date().toISOString();
        if (id > 0) {
          const existing = db.darbarSessions.find((s) => s.id === id);
          if (!existing) {
            throw Object.assign(new Error('Session not found'), { statusCode: 404 });
          }
          const activeCount = db.appointments.filter(
            (a) => a.sessionId === id && a.status !== 'Cancelled',
          ).length;
          if (capacity < activeCount) {
            throw Object.assign(
              new Error(`Capacity cannot be lower than ${activeCount} active bookings`),
              { statusCode: 409 },
            );
          }
          const rescheduled =
            existing.at !== atDate.toISOString() || existing.venue !== venue;
          existing.title = title;
          existing.at = atDate.toISOString();
          existing.endAt = endDate.toISOString();
          existing.venue = venue;
          existing.address = address;
          existing.mapUrl = mapUrl;
          existing.capacity = capacity;
          existing.state = state;
          existing.regOpensAt = regOpensAt;
          existing.regClosesAt = regClosesAt;
          existing.instructions = instructions;
          existing.updatedAt = ts;

          if (rescheduled || state === 'Cancelled') {
            for (const a of db.appointments) {
              if (a.sessionId === id && a.status !== 'Cancelled') {
                if (state === 'Cancelled') {
                  a.status = 'Cancelled';
                  a.updates.push({
                    at: ts,
                    status: 'Cancelled',
                    note: 'Session cancelled by office.',
                    actor: req.admin!.name,
                  });
                } else {
                  a.updates.push({
                    at: ts,
                    status: a.status,
                    note: 'Session date, time, or venue updated.',
                    actor: req.admin!.name,
                  });
                }
                a.updatedAt = ts;
                queueNotification(db, {
                  ref: a.ref,
                  status: state === 'Cancelled' ? 'Cancelled' : 'Rescheduled',
                  phone: a.phone,
                  lang: a.lang,
                  token: a.token,
                  sessionAt: existing.at,
                  venue: existing.venue,
                  notifyConsent: a.notifyConsent,
                });
              }
            }
          }
          addAudit(
            db,
            { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
            'SESSION_UPDATED',
            `session-${id}`,
            `Updated "${title}" (${state}, cap ${capacity})`,
          );
          return toPublicSession(db, existing);
        }

        const newSession: DarbarSession = {
          id: db.nextSessionId++,
          title,
          at: atDate.toISOString(),
          endAt: endDate.toISOString(),
          venue,
          address,
          mapUrl: mapUrl || db.publicSettings.mapUrl,
          capacity,
          seq: 0,
          regOpensAt,
          regClosesAt,
          state,
          instructions,
          createdAt: ts,
          updatedAt: ts,
        };
        db.darbarSessions.push(newSession);
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          'SESSION_CREATED',
          `session-${newSession.id}`,
          `Created "${title}" (${state}, cap ${capacity})`,
        );
        return toPublicSession(db, newSession);
      });

      res.json(saved);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Update appointment status / token queue / internal note / convert to complaint
  api.post('/admin/appointments/update', requireRole('staff'), async (req: AuthedRequest, res) => {
    try {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const ref = reqStr(b, 'ref', 40).toUpperCase();
      const status = reqStr(b, 'status', 30) as AppointmentStatus;
      const validStatuses: AppointmentStatus[] = [
        'Booked',
        'Checked in',
        'Waiting',
        'Called',
        'In meeting',
        'Completed',
        'Absent',
        'Cancelled',
      ];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid appointment status' });
        return;
      }
      const note = optStr(b, 'note', 600);
      const internalNote = optStr(b, 'internalNote', 600);
      const assignedOfficer = optStr(b, 'assignedOfficer', 80);

      const updated = await withTransaction((db) => {
        const appt = db.appointments.find((a) => a.ref === ref);
        if (!appt) {
          throw Object.assign(new Error('Appointment not found'), { statusCode: 404 });
        }
        const session = db.darbarSessions.find((s) => s.id === appt.sessionId);
        const ts = new Date().toISOString();
        const statusChanged = appt.status !== status;
        appt.status = status;
        if (assignedOfficer !== '') appt.assignedOfficer = assignedOfficer;
        if (statusChanged || note) {
          appt.updates.push({ at: ts, status, note, actor: req.admin!.name });
        }
        if (internalNote) {
          appt.internalNotes.push({
            id: `note-${generateOpaqueToken(4)}`,
            at: ts,
            actor: req.admin!.name,
            note: internalNote,
          });
        }
        appt.updatedAt = ts;
        if (statusChanged) {
          queueNotification(db, {
            ref: appt.ref,
            status,
            phone: appt.phone,
            lang: appt.lang,
            token: appt.token,
            sessionAt: session?.at ?? null,
            venue: session?.venue ?? null,
            notifyConsent: appt.notifyConsent,
          });
        }
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          'APPOINTMENT_UPDATED',
          ref,
          `Status -> ${status}${note ? ' (with public note)' : ''}${internalNote ? ' (internal note)' : ''}`,
        );
        return appt;
      });
      res.json(updated);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Admin walk-in registration
  api.post('/admin/appointments/walkin', requireRole('staff'), async (req: AuthedRequest, res) => {
    try {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const sessionId = Number(b.sessionId);
      const name = reqStr(b, 'name', 90);
      const phone = validatePhone(reqStr(b, 'phone', 16));
      const area = reqStr(b, 'area', 160);
      const category = optStr(b, 'category', 80) || 'Other';
      const subject = optStr(b, 'subject', 140) || 'Walk-in visit';
      const issue = optStr(b, 'issue', 1800) || subject;
      const lang = validateLang(b.lang);

      const appt = await withTransaction((db) => {
        const session = db.darbarSessions.find((s) => s.id === sessionId);
        if (!session) throw Object.assign(new Error('Session not found'), { statusCode: 404 });
        const activeCount = db.appointments.filter(
          (a) => a.sessionId === sessionId && a.status !== 'Cancelled',
        ).length;
        if (activeCount >= session.capacity) {
          throw Object.assign(new Error('Session capacity full'), { statusCode: 409 });
        }
        const ts = new Date().toISOString();
        const ref = generateReference('JD', db.nextAppointmentNum++);
        session.seq += 1;
        const created = {
          id: `apt-${generateOpaqueToken(8)}`,
          ref,
          verifyToken: generateOpaqueToken(16),
          sessionId,
          token: session.seq,
          name,
          phone,
          email: '',
          area,
          ward: '18',
          category,
          subject,
          issue,
          lang,
          status: 'Checked in' as AppointmentStatus,
          assignedOfficer: req.admin!.name,
          consent: true,
          notifyConsent: false,
          updates: [{ at: ts, status: 'Checked in', note: 'Walk-in registration', actor: req.admin!.name }],
          internalNotes: [],
          attachments: [],
          createdAt: ts,
          updatedAt: ts,
        };
        db.appointments.unshift(created);
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          'WALKIN_CREATED',
          ref,
          `Walk-in token #${created.token} for ${session.title}`,
        );
        return created;
      });
      res.status(201).json(appt);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Update complaint status / department / priority / internal note / resolution photo
  api.post('/admin/complaints/update', requireRole('staff'), async (req: AuthedRequest, res) => {
    try {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const ref = reqStr(b, 'ref', 40).toUpperCase();
      const status = reqStr(b, 'status', 30) as ComplaintStatus;
      const validStatuses: ComplaintStatus[] = [
        'Received',
        'Review',
        'Assigned',
        'Forwarded',
        'Progress',
        'InfoRequired',
        'Resolved',
        'Closed',
        'Reopened',
      ];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: 'Invalid complaint status' });
        return;
      }
      const note = optStr(b, 'note', 800);
      const internalNote = optStr(b, 'internalNote', 800);
      const departmentId = optStr(b, 'departmentId', 40);
      const assignedStaffId = optStr(b, 'assignedStaffId', 40);
      const externalRef = optStr(b, 'externalRef', 80);
      const expectedDate = optStr(b, 'expectedDate', 30);
      const priority = (
        ['Low', 'Normal', 'High', 'Urgent'].includes(String(b.priority))
          ? String(b.priority)
          : ''
      ) as PriorityLevel | '';

      let resPhotoMeta = null;
      if (b.resolutionPhoto && typeof b.resolutionPhoto === 'object') {
        resPhotoMeta = saveValidatedAttachment(
          b.resolutionPhoto as { name?: unknown; mimeType?: unknown; dataBase64?: unknown },
          'resolution',
        );
      }

      const updated = await withTransaction((db) => {
        const cmp = db.complaints.find((c) => c.ref === ref);
        if (!cmp) throw Object.assign(new Error('Complaint not found'), { statusCode: 404 });
        const ts = new Date().toISOString();
        const statusChanged = cmp.status !== status;
        cmp.status = status;
        if (Object.hasOwn(b, 'departmentId')) cmp.departmentId = departmentId;
        if (Object.hasOwn(b, 'assignedStaffId')) cmp.assignedStaffId = assignedStaffId;
        if (externalRef) cmp.externalRef = externalRef;
        if (expectedDate) cmp.expectedDate = expectedDate;
        if (priority) cmp.priority = priority;
        if (resPhotoMeta) cmp.resolutionPhotos.push(resPhotoMeta);
        if (statusChanged || note) {
          cmp.updates.push({ at: ts, status, note, actor: req.admin!.name });
        }
        if (internalNote) {
          cmp.internalNotes.push({
            id: `note-${generateOpaqueToken(4)}`,
            at: ts,
            actor: req.admin!.name,
            note: internalNote,
          });
        }
        cmp.updatedAt = ts;
        if (statusChanged) {
          queueNotification(db, {
            ref: cmp.ref,
            status,
            phone: cmp.phone,
            lang: cmp.lang,
            token: null,
            sessionAt: null,
            venue: null,
            notifyConsent: cmp.notifyConsent,
          });
        }
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          'COMPLAINT_UPDATED',
          ref,
          `Status -> ${status}${priority ? `, priority ${priority}` : ''}`,
        );
        return cmp;
      });
      res.json(updated);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Convert appointment to complaint
  api.post('/admin/appointments/convert', requireRole('staff'), async (req: AuthedRequest, res) => {
    try {
      const ref = reqStr((req.body ?? {}) as Record<string, unknown>, 'ref', 40).toUpperCase();
      const created = await withTransaction((db) => {
        const appt = db.appointments.find((a) => a.ref === ref);
        if (!appt) throw Object.assign(new Error('Appointment not found'), { statusCode: 404 });
        const ts = new Date().toISOString();
        const cmpRef = generateReference('GR', db.nextComplaintNum++);
        const cmp = {
          id: `cmp-${generateOpaqueToken(8)}`,
          ref: cmpRef,
          name: appt.name,
          phone: appt.phone,
          category: appt.category,
          subject: appt.subject,
          issue: appt.issue,
          area: appt.area,
          location: appt.area,
          landmark: '',
          latLng: '',
          municipalRef: '',
          externalRef: appt.ref,
          lang: appt.lang,
          status: 'Received' as ComplaintStatus,
          priority: 'Normal' as PriorityLevel,
          departmentId: '',
          assignedStaffId: '',
          expectedDate: '',
          followUpDate: '',
          rating: null,
          feedback: '',
          consent: true,
          notifyConsent: appt.notifyConsent,
          updates: [
            { at: ts, status: 'Received', note: `Converted from appointment ${appt.ref}`, actor: req.admin!.name },
          ],
          internalNotes: [],
          attachments: [...appt.attachments],
          resolutionPhotos: [],
          createdAt: ts,
          updatedAt: ts,
        };
        db.complaints.unshift(cmp);
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          'APPT_CONVERTED',
          appt.ref,
          `Converted to complaint ${cmpRef}`,
        );
        return cmp;
      });
      res.status(201).json(created);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Departments CRUD
  api.post('/admin/departments', requireRole('office_admin'), async (req: AuthedRequest, res) => {
    try {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const id = optStr(b, 'id', 40);
      const name = reqStr(b, 'name', 80);
      const contactName = optStr(b, 'contactName', 80);
      const internalEmail = optStr(b, 'internalEmail', 120);
      const followUpDays = Math.max(1, Math.min(90, Number(b.followUpDays) || 7));
      const active = b.active !== false;

      const saved = await withTransaction((db) => {
        const ts = new Date().toISOString();
        if (id) {
          const existing = db.departments.find((d) => d.id === id);
          if (!existing) throw Object.assign(new Error('Department not found'), { statusCode: 404 });
          existing.name = name;
          existing.contactName = contactName;
          existing.internalEmail = internalEmail;
          existing.followUpDays = followUpDays;
          existing.active = active;
          existing.updatedAt = ts;
          addAudit(
            db,
            { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
            'DEPT_UPDATED',
            id,
            `Updated department "${name}"`,
          );
          return existing;
        }
        const created = {
          id: `dept-${generateOpaqueToken(4)}`,
          name,
          contactName,
          internalEmail,
          followUpDays,
          active,
          createdAt: ts,
          updatedAt: ts,
        };
        db.departments.push(created);
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          'DEPT_CREATED',
          created.id,
          `Created department "${name}"`,
        );
        return created;
      });
      res.json(saved);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Team & role management (super_admin only)
  api.post('/admin/team', requireRole('super_admin'), async (req: AuthedRequest, res) => {
    try {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const name = reqStr(b, 'name', 80);
      const email = reqStr(b, 'email', 120).toLowerCase();
      const role = reqStr(b, 'role', 20) as AdminRole;
      if (!['super_admin', 'office_admin', 'staff', 'viewer'].includes(role)) {
        res.status(400).json({ error: 'Invalid role' });
        return;
      }
      const password = reqStr(b, 'password', 256, 12);

      const saved = await withTransaction((db) => {
        if (db.adminUsers.some((u) => u.email === email)) {
          throw Object.assign(new Error('Email already exists'), { statusCode: 409 });
        }
        const ts = new Date().toISOString();
        const user = {
          id: `usr-${generateOpaqueToken(6)}`,
          email,
          name,
          role,
          passwordHash: hashPassword(password),
          active: true,
          createdAt: ts,
          updatedAt: ts,
        };
        db.adminUsers.push(user);
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          'TEAM_ADDED',
          email,
          `Added ${role} account`,
        );
        return sanitizeAdminUser(user);
      });
      res.status(201).json(saved);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  api.post('/admin/team/revoke', requireRole('super_admin'), async (req: AuthedRequest, res) => {
    try {
      const id = reqStr((req.body ?? {}) as Record<string, unknown>, 'id', 40);
      const active = Boolean((req.body ?? {}).active);
      await withTransaction((db) => {
        const u = db.adminUsers.find((x) => x.id === id);
        if (!u) throw Object.assign(new Error('User not found'), { statusCode: 404 });
        u.active = active;
        u.updatedAt = new Date().toISOString();
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          active ? 'TEAM_RESTORED' : 'TEAM_REVOKED',
          u.email,
          `Account active=${active}`,
        );
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Operational settings
  api.post('/admin/settings', requireRole('super_admin'), async (req: AuthedRequest, res) => {
    try {
      const b = (req.body ?? {}) as Record<string, unknown>;
      const instagramUrl = optStr(b, 'instagramUrl', 300);
      const mapUrl = optStr(b, 'mapUrl', 400);
      if (!isValidHttpUrl(instagramUrl) || !isValidHttpUrl(mapUrl)) {
        res.status(400).json({ error: 'Invalid URL' });
        return;
      }
      const saved = await withTransaction((db) => {
        db.publicSettings = {
          officeAddress: optStr(b, 'officeAddress', 300),
          officePhone: optStr(b, 'officePhone', 40),
          officeEmail: optStr(b, 'officeEmail', 120),
          officeHours: optStr(b, 'officeHours', 160),
          publicNotice: optStr(b, 'publicNotice', 500),
          instagramUrl: instagramUrl || db.publicSettings.instagramUrl,
          mapUrl: mapUrl || db.publicSettings.mapUrl,
          registrationEnabled: b.registrationEnabled !== false,
          updatedAt: new Date().toISOString(),
        };
        addAudit(
          db,
          { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
          'SETTINGS_UPDATED',
          'publicSettings',
          'Updated constituency office operational settings',
        );
        return db.publicSettings;
      });
      res.json(saved);
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Retry failed notification
  api.post('/admin/notifications/retry', requireRole('office_admin'), async (req: AuthedRequest, res) => {
    try {
      const id = reqStr((req.body ?? {}) as Record<string, unknown>, 'id', 40);
      const hasWebhook = Boolean(
        process.env.NOTIFY_URL?.startsWith('https://') && process.env.NOTIFY_TOKEN,
      );
      await withTransaction((db) => {
        const item = db.notificationQueue.find((n) => n.id === id);
        if (!item) throw Object.assign(new Error('Notification not found'), { statusCode: 404 });
        item.tries = 0;
        item.dueAt = Date.now();
        item.state = hasWebhook ? 'queued' : 'unconfigured';
        item.lastError = hasWebhook ? '' : 'Notification webhook not configured';
        item.updatedAt = new Date().toISOString();
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string };
      res.status(e.statusCode || 500).json({ error: e.message || 'Server error' });
    }
  });

  // Formula-injection-safe CSV export (audited)
  api.get('/admin/export/:kind', requireRole('office_admin'), async (req: AuthedRequest, res) => {
    const kind = String(req.params.kind || '');
    const db = readDb();
    let lines: string[] = [];
    if (kind === 'appointments') {
      lines = [
        ['Ref', 'Token', 'Session', 'Name', 'Phone', 'Area', 'Category', 'Status', 'Created'].map(csvCell).join(','),
        ...db.appointments.map((a) => {
          const s = db.darbarSessions.find((x) => x.id === a.sessionId);
          return [a.ref, a.token, s?.title ?? '', a.name, a.phone, a.area, a.category, a.status, a.createdAt]
            .map(csvCell)
            .join(',');
        }),
      ];
    } else if (kind === 'complaints') {
      lines = [
        ['Ref', 'Name', 'Phone', 'Category', 'Subject', 'Area', 'Priority', 'Department', 'Status', 'Created'].map(csvCell).join(','),
        ...db.complaints.map((c) => {
          const d = db.departments.find((x) => x.id === c.departmentId);
          return [c.ref, c.name, c.phone, c.category, c.subject, c.area, c.priority, d?.name ?? '', c.status, c.createdAt]
            .map(csvCell)
            .join(',');
        }),
      ];
    } else {
      res.status(400).json({ error: 'Unknown export type' });
      return;
    }

    await withTransaction((draft) => {
      addAudit(
        draft,
        { id: req.admin!.userId, name: req.admin!.name, role: req.admin!.role },
        'REPORT_EXPORTED',
        kind,
        `Exported ${kind} CSV (${lines.length - 1} rows)`,
      );
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gbp007-${kind}.csv"`);
    res.send('\uFEFF' + lines.join('\r\n'));
  });

  // Catch-all JSON 404 for unknown API paths (never return HTML for /api/*)
  api.use((req, res) => {
    res.status(404).json({
      error: `API route not found: ${req.method} /api${req.path}`,
      code: 'ROUTE_NOT_FOUND',
    });
  });

  app.use('/api', api);

  // Structured error handler with safe diagnostic requestId
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const requestId = `req-${randomBytes(6).toString('hex')}`;
    const e = err as { statusCode?: number; type?: string; message?: string };
    const status = e.statusCode || (e.type === 'entity.too.large' ? 413 : 500);
    console.error(`[${requestId}]`, e.message || err);
    res.status(status).json({
      error:
        status === 413
          ? 'Uploaded payload is too large'
          : status >= 500
            ? 'Server error. Please try again.'
            : e.message || 'Request failed',
      code: status >= 500 ? 'SERVER_ERROR' : 'REQUEST_ERROR',
      requestId,
    });
  });

  return app;
}
