import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminRole,
  AdminUserRecord,
  AttachmentMeta,
  DepartmentRecord,
  LangCode,
  OfficeDatabase,
  PublicSettings,
} from './types';

export const OFFICE_MAP_URL = 'https://maps.app.goo.gl/V5y8kWTCHyaKK3Mb8';
export const OFFICE_COORDS = { lat: 19.4167048, lng: 72.8460512 } as const;
export const DEFAULT_INSTAGRAM_URL =
  'https://www.instagram.com/gbp007_ganeshbalkrishnapatil/';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL === '1' ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.NETLIFY === 'true',
);
const DATA_DIR = path.resolve(
  process.env.DATA_DIR
    ? process.env.DATA_DIR
    : IS_SERVERLESS
      ? '/tmp/gbp007-data'
      : path.join(process.cwd(), 'data'),
);
const DB_FILE = path.join(DATA_DIR, 'office-store.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

let lastDbOperationAt = '';

export function getStorageInfo() {
  const firebaseConfigured = Boolean(
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY,
  );
  return {
    storageMode: IS_SERVERLESS ? ('ephemeral-tmp' as const) : ('local-disk' as const),
    isServerless: IS_SERVERLESS,
    persistentConfigured: !IS_SERVERLESS || firebaseConfigured,
    firebaseEnvConfigured: firebaseConfigured,
    dataDir: DATA_DIR,
    lastDbOperationAt: lastDbOperationAt || null,
  };
}

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true, mode: 0o700 });
}

function nowIso(): string {
  return new Date().toISOString();
}

function createInitialDepartments(): DepartmentRecord[] {
  const ts = nowIso();
  const names = [
    'Water Supply',
    'Roads',
    'Drainage',
    'Sanitation',
    'Health',
    'Education',
    'Electrical',
    'Public Works',
    'General Administration',
  ];
  return names.map((name, i) => ({
    id: `dept-${i + 1}`,
    name,
    contactName: '',
    internalEmail: '',
    followUpDays: 7,
    active: true,
    createdAt: ts,
    updatedAt: ts,
  }));
}

function buildIstSlotIso(daysFromNow: number, hourIst: number, minuteIst = 0): string {
  const now = new Date();
  const baseUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysFromNow));
  // IST is UTC+05:30 => subtract 5h30m from IST clock time to produce exact UTC ISO string
  const slotMs = baseUtc.getTime() + (hourIst * 60 + minuteIst - 330) * 60_000;
  return new Date(slotMs).toISOString();
}

function createDefaultUpcomingSessions() {
  const ts = nowIso();
  const specs = [
    { id: 1, days: 1, startH: 10, endH: 13, title: 'Janata Darbar — Morning Office Slot' },
    { id: 2, days: 3, startH: 16, endH: 19, title: 'Janata Darbar — Evening Public Hearing' },
    { id: 3, days: 6, startH: 10, endH: 13, title: 'Janata Darbar — Weekly Ward 18 Session' },
  ];
  return specs.map((spec) => ({
    id: spec.id,
    title: spec.title,
    at: buildIstSlotIso(spec.days, spec.startH),
    endAt: buildIstSlotIso(spec.days, spec.endH),
    venue: 'Ward 18 Constituency Office, Vasai East',
    address: 'Vasai East, Palghar, Maharashtra 401208',
    mapUrl: OFFICE_MAP_URL,
    capacity: 50,
    seq: 0,
    regOpensAt: '',
    regClosesAt: '',
    state: 'Open' as const,
    instructions: 'Bring your digital QR pass (or Token Number) and any relevant supporting documents 10 minutes before your turn.',
    createdAt: ts,
    updatedAt: ts,
  }));
}

export function formatTokenCode(token: number): string {
  return `JD-${String(token).padStart(3, '0')}`;
}

function createEmptyDb(): OfficeDatabase {
  const ts = nowIso();
  const settings: PublicSettings = {
    officeAddress: 'Ward 18 Constituency Office, Vasai East, Palghar, Maharashtra 401208',
    officePhone: '',
    officeEmail: '',
    officeHours: 'Mon – Sat, 10:00 AM – 7:00 PM IST',
    publicNotice: '',
    instagramUrl: DEFAULT_INSTAGRAM_URL,
    mapUrl: OFFICE_MAP_URL,
    registrationEnabled: true,
    updatedAt: ts,
  };
  return {
    version: 1,
    nextSessionId: 4,
    nextAppointmentNum: 1,
    nextComplaintNum: 1,
    adminUsers: [],
    darbarSessions: createDefaultUpcomingSessions(),
    appointments: [],
    complaints: [],
    departments: createInitialDepartments(),
    notificationQueue: [],
    auditLogs: [],
    publicSettings: settings,
  };
}

let cachedDb: OfficeDatabase | null = null;
let txChain: Promise<void> = Promise.resolve();

function loadDb(): OfficeDatabase {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    cachedDb = createEmptyDb();
    persistDb(cachedDb);
    return cachedDb;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  cachedDb = JSON.parse(raw) as OfficeDatabase;
  return cachedDb;
}

function persistDb(db: OfficeDatabase): void {
  ensureDirs();
  const tmpFile = `${DB_FILE}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  fs.renameSync(tmpFile, DB_FILE);
  lastDbOperationAt = nowIso();
}

/** Read-only snapshot access (never mutates persisted state). */
export function readDb(): OfficeDatabase {
  return loadDb();
}

/** Strictly serialized transactional mutation with atomic disk commit. */
export async function withTransaction<T>(
  fn: (db: OfficeDatabase) => T | Promise<T>,
): Promise<T> {
  const prev = txChain;
  let release!: () => void;
  txChain = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    const db = loadDb();
    const draft = structuredClone(db);
    const result = await fn(draft);
    persistDb(draft);
    cachedDb = draft;
    return result;
  } finally {
    release();
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function timingSafeStringMatch(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function generateOpaqueToken(bytes = 24): string {
  return randomBytes(bytes).toString('hex');
}

export function generateReference(prefix: 'JD' | 'GR', seq: number): string {
  const year = new Date().getFullYear();
  return `GBP-${prefix}-${year}-${String(seq).padStart(6, '0')}`;
}

export function addAudit(
  db: OfficeDatabase,
  actor: { id: string; name: string; role: AdminRole },
  action: string,
  target: string,
  summary: string,
): void {
  db.auditLogs.unshift({
    id: `aud-${randomBytes(8).toString('hex')}`,
    at: nowIso(),
    actorId: actor.id,
    actorName: actor.name,
    role: actor.role,
    action,
    target,
    summary: summary.slice(0, 400),
  });
  if (db.auditLogs.length > 2000) {
    db.auditLogs.length = 2000;
  }
}

export function queueNotification(
  db: OfficeDatabase,
  input: {
    ref: string;
    status: string;
    phone: string;
    lang: LangCode;
    token: number | null;
    sessionAt: string | null;
    venue: string | null;
    notifyConsent: boolean;
  },
): void {
  if (!input.notifyConsent) return;
  const hasWebhook = Boolean(
    process.env.NOTIFY_URL?.startsWith('https://') && process.env.NOTIFY_TOKEN,
  );
  const ts = nowIso();
  const eventId = `evt-${createHash('sha256')
    .update(`${input.ref}:${input.status}:${input.sessionAt ?? ''}:${Date.now()}`)
    .digest('hex')
    .slice(0, 16)}`;

  db.notificationQueue.unshift({
    id: `ntf-${randomBytes(8).toString('hex')}`,
    eventId,
    ref: input.ref,
    status: input.status,
    phone: input.phone,
    lang: input.lang,
    token: input.token,
    sessionAt: input.sessionAt,
    venue: input.venue,
    tries: 0,
    dueAt: Date.now(),
    state: hasWebhook ? 'queued' : 'unconfigured',
    lastError: hasWebhook ? '' : 'Notification webhook not configured',
    createdAt: ts,
    updatedAt: ts,
  });
  if (db.notificationQueue.length > 2000) {
    db.notificationQueue.length = 2000;
  }
}

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

function matchesMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

export function saveValidatedAttachment(
  input: { name?: unknown; mimeType?: unknown; dataBase64?: unknown },
  kind: 'evidence' | 'resolution',
): AttachmentMeta | null {
  if (!input || typeof input !== 'object') return null;
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType.trim() : '';
  const ext = ALLOWED_MIME_EXT[mimeType];
  if (!ext) {
    throw Object.assign(new Error('Unsupported file type'), { statusCode: 415 });
  }
  const b64 = typeof input.dataBase64 === 'string' ? input.dataBase64 : '';
  if (!b64 || b64.length > 3_100_000) {
    throw Object.assign(new Error('File exceeds 2 MB limit'), { statusCode: 415 });
  }
  const buf = Buffer.from(b64, 'base64');
  if (buf.length === 0 || buf.length > 2_100_000 || !matchesMagicBytes(buf, mimeType)) {
    throw Object.assign(new Error('Invalid or corrupted file'), { statusCode: 415 });
  }
  ensureDirs();
  const id = `att-${randomBytes(12).toString('hex')}`;
  const storedName = `${id}${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, storedName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw Object.assign(new Error('Invalid file path'), { statusCode: 400 });
  }
  fs.writeFileSync(resolved, buf, { mode: 0o600 });

  return {
    id,
    filename: storedName,
    mimeType,
    size: buf.length,
    kind,
    uploadedAt: nowIso(),
  };
}

export function resolveAttachmentPath(filename: string): string | null {
  if (!/^att-[a-f0-9]{24}\.(jpg|png|webp|pdf)$/.test(filename)) return null;
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

/** Protect CSV spreadsheet exports against formula injection. */
export function csvCell(value: unknown): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function sanitizeAdminUser(u: AdminUserRecord) {
  const {
    passwordHash: _omitted,
    totpSecret: _secret,
    totpLastStep: _step,
    recoveryCodeHashes: _recovery,
    ...safe
  } = u;
  return {
    ...safe,
    totpEnabled: Boolean(u.totpEnabled && u.totpSecret),
  };
}
