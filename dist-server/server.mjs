// server.ts
import "dotenv/config";
import express2 from "express";
import path3 from "node:path";
import { createServer as createViteServer } from "vite";

// server/app.ts
import "dotenv/config";
import express from "express";
import path2 from "node:path";
import fs2 from "node:fs";
import { createHmac as createHmac2, randomBytes as randomBytes3, timingSafeEqual as timingSafeEqual3 } from "node:crypto";

// server/store.ts
import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual
} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
var OFFICE_MAP_URL = "https://maps.app.goo.gl/V5y8kWTCHyaKK3Mb8";
var DEFAULT_INSTAGRAM_URL = "https://www.instagram.com/gbp007_ganeshbalkrishnapatil/";
var IS_SERVERLESS = Boolean(
  process.env.VERCEL === "1" || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY === "true"
);
var DATA_DIR = path.resolve(
  process.env.DATA_DIR ? process.env.DATA_DIR : IS_SERVERLESS ? "/tmp/gbp007-data" : path.join(process.cwd(), "data")
);
var DB_FILE = path.join(DATA_DIR, "office-store.json");
var UPLOADS_DIR = path.join(DATA_DIR, "uploads");
var lastDbOperationAt = "";
function getStorageInfo() {
  const firebaseConfigured = Boolean(
    process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY
  );
  return {
    storageMode: IS_SERVERLESS ? "ephemeral-tmp" : "local-disk",
    isServerless: IS_SERVERLESS,
    persistentConfigured: !IS_SERVERLESS || firebaseConfigured,
    firebaseEnvConfigured: firebaseConfigured,
    dataDir: DATA_DIR,
    lastDbOperationAt: lastDbOperationAt || null
  };
}
function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 448 });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true, mode: 448 });
}
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function createInitialDepartments() {
  const ts = nowIso();
  const names = [
    "Water Supply",
    "Roads",
    "Drainage",
    "Sanitation",
    "Health",
    "Education",
    "Electrical",
    "Public Works",
    "General Administration"
  ];
  return names.map((name, i) => ({
    id: `dept-${i + 1}`,
    name,
    contactName: "",
    internalEmail: "",
    followUpDays: 7,
    active: true,
    createdAt: ts,
    updatedAt: ts
  }));
}
function buildIstSlotIso(daysFromNow, hourIst, minuteIst = 0) {
  const now = /* @__PURE__ */ new Date();
  const baseUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysFromNow));
  const slotMs = baseUtc.getTime() + (hourIst * 60 + minuteIst - 330) * 6e4;
  return new Date(slotMs).toISOString();
}
function createDefaultUpcomingSessions() {
  const ts = nowIso();
  const specs = [
    { id: 1, days: 1, startH: 10, endH: 13, title: "Janata Darbar \u2014 Morning Office Slot" },
    { id: 2, days: 3, startH: 16, endH: 19, title: "Janata Darbar \u2014 Evening Public Hearing" },
    { id: 3, days: 6, startH: 10, endH: 13, title: "Janata Darbar \u2014 Weekly Ward 18 Session" }
  ];
  return specs.map((spec) => ({
    id: spec.id,
    title: spec.title,
    at: buildIstSlotIso(spec.days, spec.startH),
    endAt: buildIstSlotIso(spec.days, spec.endH),
    venue: "Ward 18 Constituency Office, Vasai East",
    address: "Vasai East, Palghar, Maharashtra 401208",
    mapUrl: OFFICE_MAP_URL,
    capacity: 50,
    seq: 0,
    regOpensAt: "",
    regClosesAt: "",
    state: "Open",
    instructions: "Bring your digital QR pass (or Token Number) and any relevant supporting documents 10 minutes before your turn.",
    createdAt: ts,
    updatedAt: ts
  }));
}
function formatTokenCode(token) {
  return `JD-${String(token).padStart(3, "0")}`;
}
function createEmptyDb() {
  const ts = nowIso();
  const settings = {
    officeAddress: "Ward 18 Constituency Office, Vasai East, Palghar, Maharashtra 401208",
    officePhone: "",
    officeEmail: "",
    officeHours: "Mon \u2013 Sat, 10:00 AM \u2013 7:00 PM IST",
    publicNotice: "",
    instagramUrl: DEFAULT_INSTAGRAM_URL,
    mapUrl: OFFICE_MAP_URL,
    registrationEnabled: true,
    updatedAt: ts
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
    publicSettings: settings
  };
}
var cachedDb = null;
var txChain = Promise.resolve();
function loadDb() {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    cachedDb = createEmptyDb();
    persistDb(cachedDb);
    return cachedDb;
  }
  const raw = fs.readFileSync(DB_FILE, "utf8");
  cachedDb = JSON.parse(raw);
  return cachedDb;
}
function persistDb(db) {
  ensureDirs();
  const tmpFile = `${DB_FILE}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), {
    encoding: "utf8",
    mode: 384
  });
  fs.renameSync(tmpFile, DB_FILE);
  lastDbOperationAt = nowIso();
}
function readDb() {
  return loadDb();
}
async function withTransaction(fn) {
  const prev = txChain;
  let release;
  txChain = new Promise((resolve) => {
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
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
function timingSafeStringMatch(a, b) {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
function generateOpaqueToken(bytes = 24) {
  return randomBytes(bytes).toString("hex");
}
function generateReference(prefix, seq) {
  const year = (/* @__PURE__ */ new Date()).getFullYear();
  return `GBP-${prefix}-${year}-${String(seq).padStart(6, "0")}`;
}
function addAudit(db, actor, action, target, summary) {
  db.auditLogs.unshift({
    id: `aud-${randomBytes(8).toString("hex")}`,
    at: nowIso(),
    actorId: actor.id,
    actorName: actor.name,
    role: actor.role,
    action,
    target,
    summary: summary.slice(0, 400)
  });
  if (db.auditLogs.length > 2e3) {
    db.auditLogs.length = 2e3;
  }
}
function queueNotification(db, input) {
  if (!input.notifyConsent) return;
  const hasWebhook = Boolean(
    process.env.NOTIFY_URL?.startsWith("https://") && process.env.NOTIFY_TOKEN
  );
  const ts = nowIso();
  const eventId = `evt-${createHash("sha256").update(`${input.ref}:${input.status}:${input.sessionAt ?? ""}:${Date.now()}`).digest("hex").slice(0, 16)}`;
  db.notificationQueue.unshift({
    id: `ntf-${randomBytes(8).toString("hex")}`,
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
    state: hasWebhook ? "queued" : "unconfigured",
    lastError: hasWebhook ? "" : "Notification webhook not configured",
    createdAt: ts,
    updatedAt: ts
  });
  if (db.notificationQueue.length > 2e3) {
    db.notificationQueue.length = 2e3;
  }
}
var ALLOWED_MIME_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf"
};
function matchesMagicBytes(buf, mimeType) {
  if (buf.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
  }
  if (mimeType === "image/png") {
    return buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
  }
  if (mimeType === "image/webp") {
    return buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (mimeType === "application/pdf") {
    return buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  return false;
}
function saveValidatedAttachment(input, kind) {
  if (!input || typeof input !== "object") return null;
  const mimeType = typeof input.mimeType === "string" ? input.mimeType.trim() : "";
  const ext = ALLOWED_MIME_EXT[mimeType];
  if (!ext) {
    throw Object.assign(new Error("Unsupported file type"), { statusCode: 415 });
  }
  const b64 = typeof input.dataBase64 === "string" ? input.dataBase64 : "";
  if (!b64 || b64.length > 31e5) {
    throw Object.assign(new Error("File exceeds 2 MB limit"), { statusCode: 415 });
  }
  const buf = Buffer.from(b64, "base64");
  if (buf.length === 0 || buf.length > 21e5 || !matchesMagicBytes(buf, mimeType)) {
    throw Object.assign(new Error("Invalid or corrupted file"), { statusCode: 415 });
  }
  ensureDirs();
  const id = `att-${randomBytes(12).toString("hex")}`;
  const storedName = `${id}${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, storedName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw Object.assign(new Error("Invalid file path"), { statusCode: 400 });
  }
  fs.writeFileSync(resolved, buf, { mode: 384 });
  return {
    id,
    filename: storedName,
    mimeType,
    size: buf.length,
    kind,
    uploadedAt: nowIso()
  };
}
function resolveAttachmentPath(filename) {
  if (!/^att-[a-f0-9]{24}\.(jpg|png|webp|pdf)$/.test(filename)) return null;
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}
function csvCell(value) {
  const s = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}
function sanitizeAdminUser(u) {
  const {
    passwordHash: _omitted,
    totpSecret: _secret,
    totpLastStep: _step,
    recoveryCodeHashes: _recovery,
    ...safe
  } = u;
  return {
    ...safe,
    totpEnabled: Boolean(u.totpEnabled && u.totpSecret)
  };
}

// server/totp.ts
import { createHmac, randomBytes as randomBytes2, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
var BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = value << 8 | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[value >>> bits - 5 & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[value << 5 - bits & 31];
  }
  return output;
}
function base32Decode(input) {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = value << 5 | idx;
    bits += 5;
    if (bits >= 8) {
      out.push(value >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function generateTotpSecret(bytes = 20) {
  return base32Encode(randomBytes2(bytes));
}
function buildOtpAuthUri(secret, accountLabel, issuer = "GBP007") {
  const safeIssuer = encodeURIComponent(issuer);
  const safeLabel = encodeURIComponent(`${issuer}:${accountLabel}`);
  return `otpauth://totp/${safeLabel}?secret=${encodeURIComponent(secret)}&issuer=${safeIssuer}&algorithm=SHA1&digits=6&period=30`;
}
function generateTotpAtStep(secretBase32, step) {
  const key = base32Decode(secretBase32);
  if (key.length === 0) {
    throw new Error("Invalid TOTP secret");
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step), 0);
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const binary = (hmac[offset] & 127) << 24 | (hmac[offset + 1] & 255) << 16 | (hmac[offset + 2] & 255) << 8 | hmac[offset + 3] & 255;
  return String(binary % 1e6).padStart(6, "0");
}
function verifyTotpCode(secretBase32, codeInput, options = {}) {
  const code = String(codeInput || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) {
    return { valid: false, matchedStep: null };
  }
  const key = base32Decode(secretBase32);
  if (key.length === 0) {
    return { valid: false, matchedStep: null };
  }
  const nowMs = options.nowMs ?? Date.now();
  const window = options.window ?? 1;
  const currentStep = Math.floor(nowMs / 3e4);
  const codeBuf = Buffer.from(code, "utf8");
  let matchedStep = null;
  for (let offset = -window; offset <= window; offset++) {
    const step = currentStep + offset;
    if (step < 0) continue;
    const expected = generateTotpAtStep(secretBase32, step);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (timingSafeEqual2(codeBuf, expectedBuf)) {
      if (options.lastUsedStep !== void 0 && step <= options.lastUsedStep) {
        return { valid: false, matchedStep: null };
      }
      matchedStep = step;
    }
  }
  return { valid: matchedStep !== null, matchedStep };
}
function generateRecoveryCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = base32Encode(randomBytes2(5)).slice(0, 8);
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}
function normalizeRecoveryCode(input) {
  return String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
}

// server/app.ts
var SESSION_TTL_MS = 60 * 60 * 1e3;
var PENDING_MFA_TTL_MS = 5 * 60 * 1e3;
var EPHEMERAL_SECRET = randomBytes3(32).toString("hex");
function getSessionSecret() {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) return envSecret;
  return EPHEMERAL_SECRET;
}
var activeSessions = /* @__PURE__ */ new Map();
var revokedTokenHashes = /* @__PURE__ */ new Set();
var rateBuckets = /* @__PURE__ */ new Map();
function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac2("sha256", getSessionSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verifySignedToken(token) {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac2("sha256", getSessionSecret()).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual3(sigBuf, expBuf)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
function issueAdminToken(session) {
  const token = signToken({
    typ: "adm",
    sub: session.userId,
    em: session.email,
    nm: session.name,
    rl: session.role,
    exp: session.expiresAt
  });
  activeSessions.set(token, session);
  return token;
}
function resolveAdminToken(token) {
  if (!token || revokedTokenHashes.has(token)) return null;
  const cached = activeSessions.get(token);
  if (cached) {
    if (cached.expiresAt < Date.now()) {
      activeSessions.delete(token);
      return null;
    }
    return cached;
  }
  const signed = verifySignedToken(token);
  if (!signed || signed.typ !== "adm" || !signed.sub || !signed.rl || !signed.exp) return null;
  if (signed.exp < Date.now()) return null;
  return {
    userId: signed.sub,
    email: signed.em || "",
    name: signed.nm || "Admin",
    role: signed.rl,
    expiresAt: signed.exp
  };
}
var dispatching = false;
function startNotificationDispatcher() {
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of activeSessions) {
      if (v.expiresAt < now) activeSessions.delete(k);
    }
    for (const [k, v] of rateBuckets) {
      if (v.resetAt < now) rateBuckets.delete(k);
    }
  }, 6e4).unref();
  setInterval(async () => {
    const notifyUrl = process.env.NOTIFY_URL;
    const notifyToken = process.env.NOTIFY_TOKEN;
    if (dispatching || !notifyUrl?.startsWith("https://") || !notifyToken) return;
    const candidate = readDb().notificationQueue.find(
      (q) => q.state === "queued" && q.tries < 6 && q.dueAt <= Date.now()
    );
    if (!candidate) return;
    dispatching = true;
    try {
      const resp = await fetch(notifyUrl, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8e3),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${notifyToken}`,
          "Idempotency-Key": candidate.eventId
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
          tries: candidate.tries
        })
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await withTransaction((db) => {
        const row = db.notificationQueue.find((q) => q.id === candidate.id);
        if (row) {
          row.state = "accepted";
          row.lastError = "";
          row.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Dispatch error";
      await withTransaction((db) => {
        const row = db.notificationQueue.find((q) => q.id === candidate.id);
        if (row) {
          row.tries += 1;
          row.lastError = msg.slice(0, 200);
          row.dueAt = Date.now() + 6e4 * 2 ** row.tries;
          row.state = row.tries >= 6 ? "failed" : "queued";
          row.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        }
      });
    } finally {
      dispatching = false;
    }
  }, 5e3).unref();
}
function getClientIp(req) {
  if (process.env.TRUST_PROXY === "1" || process.env.VERCEL === "1") {
    const fwd = req.headers["x-forwarded-for"];
    if (typeof fwd === "string" && fwd) return fwd.split(",")[0].trim();
    const realIp = req.headers["x-real-ip"];
    if (typeof realIp === "string" && realIp) return realIp;
  }
  return req.socket.remoteAddress || "unknown";
}
function checkRate(key, maxPerMin) {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + 6e4 };
  if (bucket.resetAt < now) {
    bucket.count = 0;
    bucket.resetAt = now + 6e4;
  }
  bucket.count += 1;
  rateBuckets.set(key, bucket);
  if (bucket.count > maxPerMin) {
    throw Object.assign(new Error("Too many requests"), { statusCode: 429 });
  }
}
function reqStr(obj, key, max, min = 1) {
  const val = obj[key];
  if (typeof val !== "string") {
    throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
  }
  const trimmed = val.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
  }
  return trimmed;
}
function optStr(obj, key, max) {
  const val = obj[key];
  if (val === void 0 || val === null || val === "") return "";
  if (typeof val !== "string") {
    throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
  }
  const trimmed = val.trim();
  if (trimmed.length > max) {
    throw Object.assign(new Error(`Invalid ${key}`), { statusCode: 400 });
  }
  return trimmed;
}
function isValidHttpUrl(url) {
  if (!url) return true;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
function validatePhone(phone) {
  const clean = phone.replace(/\s+/g, "");
  if (!/^[6-9]\d{9}$/.test(clean)) {
    throw Object.assign(new Error("Enter a valid 10-digit Indian mobile number"), {
      statusCode: 400
    });
  }
  return clean;
}
function validateLang(raw) {
  if (raw === "hi" || raw === "en") return raw;
  return "mr";
}
var AVG_MINUTES_PER_TOKEN = 8;
function toPublicSession(db, s) {
  const bookedCount = db.appointments.filter(
    (a) => a.sessionId === s.id && a.status !== "Cancelled"
  ).length;
  const { seq, ...rest } = s;
  return {
    ...rest,
    bookedCount,
    available: Math.max(0, s.capacity - bookedCount),
    nextTokenPreview: seq + 1
  };
}
function isWaitingStatus(status) {
  return status === "Booked" || status === "Checked in" || status === "Waiting";
}
function isActiveStatus(status) {
  return status === "Called" || status === "In meeting";
}
function computeQueueMetrics(db, appt) {
  const sessionAppts = db.appointments.filter((a) => a.sessionId === appt.sessionId && a.status !== "Cancelled").sort((a, b) => a.token - b.token);
  const nowServing = sessionAppts.find((a) => isActiveStatus(a.status)) ?? null;
  let aheadCount = 0;
  if (isWaitingStatus(appt.status)) {
    const activeAhead = nowServing && nowServing.token !== appt.token ? 1 : 0;
    const waitingAhead = sessionAppts.filter(
      (a) => isWaitingStatus(a.status) && a.token < appt.token
    ).length;
    aheadCount = activeAhead + waitingAhead;
  }
  const estimatedWaitMins = appt.status === "Completed" || appt.status === "Cancelled" || appt.status === "Absent" ? 0 : isActiveStatus(appt.status) ? 0 : aheadCount * AVG_MINUTES_PER_TOKEN;
  return {
    tokenCode: formatTokenCode(appt.token),
    nowServingToken: nowServing?.token ?? null,
    aheadCount,
    queuePosition: isActiveStatus(appt.status) ? 0 : isWaitingStatus(appt.status) ? aheadCount + 1 : null,
    estimatedWaitMins
  };
}
function stripAppointmentForCitizen(db, a) {
  const session = db.darbarSessions.find((s) => s.id === a.sessionId);
  const metrics = computeQueueMetrics(db, a);
  return {
    type: "appointment",
    ref: a.ref,
    verifyToken: a.verifyToken,
    token: a.token,
    tokenCode: metrics.tokenCode,
    status: a.status,
    category: a.category,
    subject: a.subject,
    sessionId: a.sessionId,
    sessionTitle: session?.title ?? "",
    at: session?.at ?? "",
    endAt: session?.endAt ?? "",
    venue: session?.venue ?? "",
    address: session?.address ?? "",
    mapUrl: session?.mapUrl ?? "",
    aheadCount: metrics.aheadCount,
    queuePosition: metrics.queuePosition,
    estimatedWaitMins: metrics.estimatedWaitMins,
    nowServingToken: metrics.nowServingToken,
    updates: a.updates,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt
  };
}
function stripComplaintForCitizen(db, c) {
  const dept = db.departments.find((d) => d.id === c.departmentId);
  return {
    type: "complaint",
    ref: c.ref,
    status: c.status,
    category: c.category,
    subject: c.subject,
    area: c.area,
    departmentName: dept?.name ?? "",
    externalRef: c.externalRef,
    expectedDate: c.expectedDate,
    rating: c.rating,
    feedback: c.feedback,
    updates: c.updates,
    resolutionPhotos: c.resolutionPhotos.map((p) => ({
      id: p.id,
      filename: p.filename,
      mimeType: p.mimeType
    })),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt
  };
}
var ROLE_WEIGHT = {
  viewer: 1,
  staff: 2,
  office_admin: 3,
  super_admin: 4
};
function requireRole(minRole) {
  return (req, res, next) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const session = token ? resolveAdminToken(token) : null;
    if (!session || session.expiresAt < Date.now()) {
      res.status(401).json({ error: "Authentication required", code: "UNAUTHORIZED" });
      return;
    }
    if (session.userId !== "env-super-admin") {
      const dbUser = readDb().adminUsers.find((u) => u.id === session.userId);
      if (!dbUser || !dbUser.active) {
        activeSessions.delete(token);
        revokedTokenHashes.add(token);
        res.status(401).json({ error: "Session revoked", code: "SESSION_REVOKED" });
        return;
      }
      session.role = dbUser.role;
    }
    if (ROLE_WEIGHT[session.role] < ROLE_WEIGHT[minRole]) {
      res.status(403).json({ error: "Insufficient permissions", code: "FORBIDDEN" });
      return;
    }
    req.admin = session;
    req.bearerToken = token;
    next();
  };
}
function createApiApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16mb" }));
  const allowedOrigins = new Set(
    [
      "https://ganesh-patil-gbp007.vercel.app",
      ...(process.env.ALLOWED_ORIGINS || "").split(",")
    ].map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean)
  );
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    const origin = req.headers.origin ? String(req.headers.origin).replace(/\/+$/, "") : "";
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    }
    if (req.method === "OPTIONS" && origin && allowedOrigins.has(origin)) {
      res.status(204).end();
      return;
    }
    next();
  });
  const api = express.Router();
  api.get("/health", (_req, res) => {
    const storage = getStorageInfo();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      status: storage.persistentConfigured ? "ok" : "degraded",
      service: "gbp007-api",
      storageMode: storage.storageMode,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  api.get("/public/settings", (_req, res) => {
    const db = readDb();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ...db.publicSettings,
      otpConfigured: Boolean(process.env.OTP_WEBHOOK_URL),
      notifyConfigured: Boolean(
        process.env.NOTIFY_URL?.startsWith("https://") && process.env.NOTIFY_TOKEN
      )
    });
  });
  api.get("/schedule", (_req, res) => {
    const db = readDb();
    const nowMs = Date.now();
    const sessions = db.darbarSessions.filter((s) => s.state !== "Draft").filter((s) => {
      const t = Date.parse(s.endAt || s.at);
      return s.state === "Completed" ? false : Number.isFinite(t) && t >= nowMs - 36e5;
    }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map((s) => toPublicSession(db, s));
    res.setHeader("Cache-Control", "no-store");
    res.json({
      sessions,
      registrationEnabled: db.publicSettings.registrationEnabled,
      otpConfigured: Boolean(process.env.OTP_WEBHOOK_URL)
    });
  });
  function buildDisplayPayload(db) {
    const upcoming = db.darbarSessions.filter((s) => ["Open", "Paused", "Closed"].includes(s.state)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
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
        upcomingTokens: []
      };
    }
    const appts = db.appointments.filter((a) => a.sessionId === upcoming.id && a.status !== "Cancelled").sort((a, b) => a.token - b.token);
    const active = appts.find((a) => isActiveStatus(a.status)) ?? null;
    const waitingList = appts.filter((a) => isWaitingStatus(a.status));
    const nextWaiting = waitingList[0] ?? null;
    const checkedInCount = appts.filter((a) => a.status === "Checked in" || a.status === "Waiting").length;
    const completedCount = appts.filter((a) => a.status === "Completed").length;
    return {
      session: {
        id: upcoming.id,
        title: upcoming.title,
        at: upcoming.at,
        endAt: upcoming.endAt,
        venue: upcoming.venue,
        instructions: upcoming.instructions,
        state: upcoming.state,
        capacity: upcoming.capacity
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
          estimatedWaitMins: m.estimatedWaitMins
        };
      })
    };
  }
  api.get("/display", (_req, res) => {
    const db = readDb();
    res.setHeader("Cache-Control", "no-store");
    res.json(buildDisplayPayload(db));
  });
  api.get("/queue", (_req, res) => {
    const db = readDb();
    res.setHeader("Cache-Control", "no-store");
    res.json(buildDisplayPayload(db));
  });
  api.get("/tokens/search", (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:tokenSearch`, 60);
      const db = readDb();
      const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
      const qLower = rawQ.toLowerCase();
      const normalizedTokenQuery = qLower.replace(/^#/, "").replace(/^jd[-_\s]*/i, "").replace(/^0+/, "");
      const isNumericQuery = /^\d+$/.test(normalizedTokenQuery) && rawQ.length <= 10;
      const sessionFilter = req.query.sessionId ? Number(req.query.sessionId) : 0;
      const statusFilter = typeof req.query.status === "string" ? req.query.status.toLowerCase() : "all";
      const publicSessions = db.darbarSessions.filter((s) => s.state !== "Draft").sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      const sessionMap = new Map(publicSessions.map((s) => [s.id, s]));
      const allItems = db.appointments.filter((a) => sessionMap.has(a.sessionId)).filter((a) => !sessionFilter || a.sessionId === sessionFilter).filter((a) => {
        if (statusFilter === "waiting") return isWaitingStatus(a.status);
        if (statusFilter === "active") return isActiveStatus(a.status);
        if (statusFilter === "completed") return a.status === "Completed";
        if (statusFilter === "cancelled") return a.status === "Cancelled" || a.status === "Absent";
        return true;
      }).map((a) => {
        const s = sessionMap.get(a.sessionId);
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
          updatedAt: a.updatedAt
        };
      }).filter((item) => {
        if (!qLower) return true;
        const tokenStr = String(item.token);
        if (isNumericQuery && (tokenStr === normalizedTokenQuery || item.tokenCode.toLowerCase().includes(normalizedTokenQuery))) {
          return true;
        }
        return item.tokenCode.toLowerCase().includes(qLower) || `#${tokenStr}`.includes(qLower) || item.ref.toLowerCase().includes(qLower) || item.category.toLowerCase().includes(qLower) || item.sessionTitle.toLowerCase().includes(qLower) || item.venue.toLowerCase().includes(qLower) || item.status.toLowerCase().includes(qLower);
      }).sort((a, b) => {
        const activeRank = (st) => st === "In meeting" ? 0 : st === "Called" ? 1 : st === "Waiting" || st === "Checked in" ? 2 : st === "Booked" ? 3 : 4;
        const diff = activeRank(a.status) - activeRank(b.status);
        if (diff !== 0) return diff;
        if (a.sessionId !== b.sessionId) return Date.parse(a.at) - Date.parse(b.at);
        return a.token - b.token;
      });
      const scoped = db.appointments.filter(
        (a) => sessionMap.has(a.sessionId) && (!sessionFilter || a.sessionId === sessionFilter)
      );
      const activeItem = scoped.find((a) => isActiveStatus(a.status));
      const waitingItems = scoped.filter((a) => isWaitingStatus(a.status)).sort((a, b) => a.token - b.token);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        tokens: allItems.slice(0, 100),
        totalMatches: allItems.length,
        sessions: publicSessions.map((s) => ({
          id: s.id,
          title: s.title,
          at: s.at,
          state: s.state,
          venue: s.venue
        })),
        summary: {
          totalBooked: scoped.filter((a) => a.status !== "Cancelled").length,
          nowServingToken: activeItem?.token ?? null,
          nowServingCode: activeItem ? formatTokenCode(activeItem.token) : null,
          nextToken: waitingItems[0]?.token ?? null,
          nextTokenCode: waitingItems[0] ? formatTokenCode(waitingItems[0].token) : null,
          waitingCount: waitingItems.length,
          completedCount: scoped.filter((a) => a.status === "Completed").length
        }
      });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Unable to search tokens" });
    }
  });
  api.get("/verify/:token", (req, res) => {
    const verifyToken = String(req.params.token || "");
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
    res.setHeader("Cache-Control", "no-store");
    res.json({
      valid: true,
      ref: appt.ref,
      token: appt.token,
      tokenCode: metrics.tokenCode,
      status: appt.status,
      category: appt.category,
      sessionTitle: session?.title ?? "",
      at: session?.at ?? "",
      endAt: session?.endAt ?? "",
      venue: session?.venue ?? "",
      address: session?.address ?? "",
      mapUrl: session?.mapUrl ?? "",
      aheadCount: metrics.aheadCount,
      queuePosition: metrics.queuePosition,
      estimatedWaitMins: metrics.estimatedWaitMins,
      nowServingToken: metrics.nowServingToken,
      updatedAt: appt.updatedAt,
      updates: appt.updates.map((u) => ({ at: u.at, status: u.status }))
    });
  });
  api.post("/appointments", async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:appointments`, 15);
      const b = req.body ?? {};
      if (b.consent !== true) {
        res.status(400).json({ error: "Consent is required" });
        return;
      }
      const sessionId = Number(b.sessionId);
      if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
        res.status(400).json({ error: "Select a valid session" });
        return;
      }
      const name = reqStr(b, "name", 90);
      const phone = validatePhone(reqStr(b, "phone", 16));
      const email = optStr(b, "email", 120);
      const area = reqStr(b, "area", 160);
      const ward = optStr(b, "ward", 20);
      const category = reqStr(b, "category", 80);
      const subject = reqStr(b, "subject", 140);
      const issue = reqStr(b, "issue", 2e3);
      const lang = validateLang(b.lang);
      const notifyConsent = Boolean(b.notifyConsent);
      const idempotencyKey = optStr(b, "idempotencyKey", 80);
      const savedAttachments = [];
      if (b.attachment && typeof b.attachment === "object") {
        const meta = saveValidatedAttachment(
          b.attachment,
          "evidence"
        );
        if (meta) savedAttachments.push(meta);
      }
      const result = await withTransaction((db) => {
        if (!db.publicSettings.registrationEnabled) {
          throw Object.assign(new Error("Registrations are currently paused"), {
            statusCode: 409
          });
        }
        if (idempotencyKey) {
          const existingIdem = db.appointments.find(
            (a) => a.idempotencyKey === idempotencyKey
          );
          if (existingIdem) {
            return stripAppointmentForCitizen(db, existingIdem);
          }
        }
        const session = db.darbarSessions.find((s) => s.id === sessionId);
        if (!session || session.state !== "Open") {
          throw Object.assign(new Error("Session is not open for booking"), {
            statusCode: 409
          });
        }
        const nowMs = Date.now();
        if (Date.parse(session.endAt || session.at) < nowMs) {
          throw Object.assign(new Error("Session has already passed"), {
            statusCode: 409
          });
        }
        if (session.regOpensAt && Date.parse(session.regOpensAt) > nowMs) {
          throw Object.assign(new Error("Registration has not opened yet"), {
            statusCode: 409
          });
        }
        if (session.regClosesAt && Date.parse(session.regClosesAt) < nowMs) {
          throw Object.assign(new Error("Registration has closed"), {
            statusCode: 409
          });
        }
        const activeCount = db.appointments.filter(
          (a) => a.sessionId === sessionId && a.status !== "Cancelled"
        ).length;
        if (activeCount >= session.capacity) {
          throw Object.assign(new Error("Session is full"), { statusCode: 409 });
        }
        const duplicate = db.appointments.find(
          (a) => a.sessionId === sessionId && a.phone === phone && a.status !== "Cancelled"
        );
        if (duplicate) {
          throw Object.assign(
            new Error("An active booking already exists for this mobile number and session"),
            { statusCode: 409 }
          );
        }
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        const ref = generateReference("JD", db.nextAppointmentNum++);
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
          status: "Booked",
          assignedOfficer: "",
          consent: true,
          notifyConsent,
          idempotencyKey: idempotencyKey || void 0,
          updates: [{ at: ts, status: "Booked", note: "" }],
          internalNotes: [],
          attachments: savedAttachments,
          createdAt: ts,
          updatedAt: ts
        };
        db.appointments.unshift(appt);
        queueNotification(db, {
          ref,
          status: "Booked",
          phone,
          lang,
          token: appt.token,
          sessionAt: session.at,
          venue: session.venue,
          notifyConsent
        });
        return stripAppointmentForCitizen(db, appt);
      });
      res.status(201).json(result);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/complaints", async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:complaints`, 15);
      const b = req.body ?? {};
      if (b.consent !== true) {
        res.status(400).json({ error: "Consent is required" });
        return;
      }
      const name = reqStr(b, "name", 90);
      const phone = validatePhone(reqStr(b, "phone", 16));
      const category = reqStr(b, "category", 80);
      const subject = reqStr(b, "subject", 140);
      const issue = reqStr(b, "issue", 2400);
      const area = reqStr(b, "area", 160);
      const location = reqStr(b, "location", 260);
      const landmark = optStr(b, "landmark", 160);
      const latLng = optStr(b, "latLng", 60);
      const municipalRef = optStr(b, "municipalRef", 60);
      const lang = validateLang(b.lang);
      const notifyConsent = Boolean(b.notifyConsent);
      const idempotencyKey = optStr(b, "idempotencyKey", 80);
      const rawAttachments = Array.isArray(b.attachments) ? b.attachments.slice(0, 6) : [];
      const savedAttachments = [];
      for (const raw of rawAttachments) {
        if (raw && typeof raw === "object") {
          const meta = saveValidatedAttachment(
            raw,
            "evidence"
          );
          if (meta) savedAttachments.push(meta);
        }
      }
      const result = await withTransaction((db) => {
        if (idempotencyKey) {
          const existingIdem = db.complaints.find(
            (c) => c.idempotencyKey === idempotencyKey
          );
          if (existingIdem) {
            return stripComplaintForCitizen(db, existingIdem);
          }
        }
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        const ref = generateReference("GR", db.nextComplaintNum++);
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
          externalRef: "",
          lang,
          status: "Received",
          priority: "Normal",
          departmentId: "",
          assignedStaffId: "",
          expectedDate: "",
          followUpDate: "",
          rating: null,
          feedback: "",
          consent: true,
          notifyConsent,
          idempotencyKey: idempotencyKey || void 0,
          updates: [{ at: ts, status: "Received", note: "" }],
          internalNotes: [],
          attachments: savedAttachments,
          resolutionPhotos: [],
          createdAt: ts,
          updatedAt: ts
        };
        db.complaints.unshift(record);
        queueNotification(db, {
          ref,
          status: "Received",
          phone,
          lang,
          token: null,
          sessionAt: null,
          venue: null,
          notifyConsent
        });
        return stripComplaintForCitizen(db, record);
      });
      res.status(201).json(result);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/track", (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:track`, 30);
      const b = req.body ?? {};
      const ref = reqStr(b, "ref", 40).toUpperCase();
      const phone = validatePhone(reqStr(b, "phone", 16));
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
      res.status(404).json({ error: "Record not found. Check reference ID and mobile number." });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/appointments/cancel", async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:cancel`, 20);
      const b = req.body ?? {};
      const ref = reqStr(b, "ref", 40).toUpperCase();
      const phone = validatePhone(reqStr(b, "phone", 16));
      const updated = await withTransaction((db) => {
        const appt = db.appointments.find((a) => a.ref === ref && a.phone === phone);
        if (!appt) {
          throw Object.assign(new Error("Appointment not found"), { statusCode: 404 });
        }
        const session = db.darbarSessions.find((s) => s.id === appt.sessionId);
        if (appt.status === "Cancelled" || appt.status === "Completed") {
          throw Object.assign(new Error("Appointment can no longer be cancelled"), {
            statusCode: 409
          });
        }
        if (session && Date.parse(session.endAt || session.at) < Date.now()) {
          throw Object.assign(new Error("Session has already passed"), { statusCode: 409 });
        }
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        appt.status = "Cancelled";
        appt.updatedAt = ts;
        appt.updates.push({ at: ts, status: "Cancelled", note: "" });
        queueNotification(db, {
          ref: appt.ref,
          status: "Cancelled",
          phone: appt.phone,
          lang: appt.lang,
          token: appt.token,
          sessionAt: session?.at ?? null,
          venue: session?.venue ?? null,
          notifyConsent: appt.notifyConsent
        });
        return stripAppointmentForCitizen(db, appt);
      });
      res.json(updated);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/complaints/action", async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:cmpaction`, 20);
      const b = req.body ?? {};
      const ref = reqStr(b, "ref", 40).toUpperCase();
      const phone = validatePhone(reqStr(b, "phone", 16));
      const action = reqStr(b, "action", 30);
      const updated = await withTransaction((db) => {
        const cmp = db.complaints.find((c) => c.ref === ref && c.phone === phone);
        if (!cmp) {
          throw Object.assign(new Error("Complaint not found"), { statusCode: 404 });
        }
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        if (action === "reopen") {
          const note = reqStr(b, "note", 500);
          cmp.status = "Reopened";
          cmp.updates.push({ at: ts, status: "Reopened", note });
          queueNotification(db, {
            ref: cmp.ref,
            status: "Reopened",
            phone: cmp.phone,
            lang: cmp.lang,
            token: null,
            sessionAt: null,
            venue: null,
            notifyConsent: cmp.notifyConsent
          });
        } else if (action === "confirm") {
          cmp.status = "Closed";
          cmp.updates.push({
            at: ts,
            status: "Closed",
            note: optStr(b, "note", 300) || "Confirmed resolved by citizen."
          });
        } else if (action === "info") {
          const note = reqStr(b, "note", 600);
          cmp.updates.push({ at: ts, status: cmp.status, note });
        } else if (action === "feedback") {
          const rating = Number(b.rating);
          if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            throw Object.assign(new Error("Rating must be 1 to 5"), { statusCode: 400 });
          }
          cmp.rating = rating;
          cmp.feedback = optStr(b, "feedback", 500);
        } else {
          throw Object.assign(new Error("Invalid action"), { statusCode: 400 });
        }
        cmp.updatedAt = ts;
        return stripComplaintForCitizen(db, cmp);
      });
      res.json(updated);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/citizen/photo", (req, res) => {
    try {
      const b = req.body ?? {};
      const ref = reqStr(b, "ref", 40).toUpperCase();
      const phone = validatePhone(reqStr(b, "phone", 16));
      const filename = reqStr(b, "filename", 80);
      const db = readDb();
      const cmp = db.complaints.find((c) => c.ref === ref && c.phone === phone);
      if (!cmp) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      const match = cmp.resolutionPhotos.find((p) => p.filename === filename);
      if (!match) {
        res.status(404).json({ error: "Photo not found" });
        return;
      }
      const fullPath = resolveAttachmentPath(match.filename);
      if (!fullPath) {
        res.status(404).json({ error: "File unavailable" });
        return;
      }
      res.setHeader("Content-Type", match.mimeType);
      res.send(fs2.readFileSync(fullPath));
    } catch {
      res.status(400).json({ error: "Invalid request" });
    }
  });
  api.get("/admin/auth-state", (_req, res) => {
    const db = readDb();
    const envConfigured = Boolean(
      process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8
    );
    res.setHeader("Cache-Control", "no-store");
    res.json({
      setupRequired: !envConfigured && db.adminUsers.length === 0,
      envPasswordConfigured: envConfigured
    });
  });
  api.post("/admin/bootstrap", async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:bootstrap`, 5);
      if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8) {
        res.status(409).json({ error: "Admin password is already managed by environment." });
        return;
      }
      const b = req.body ?? {};
      const name = reqStr(b, "name", 80);
      const email = reqStr(b, "email", 120).toLowerCase();
      const password = reqStr(b, "password", 256, 12);
      const created = await withTransaction((db) => {
        if (db.adminUsers.length > 0) {
          throw Object.assign(new Error("Setup already completed"), { statusCode: 409 });
        }
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        const user = {
          id: `usr-${generateOpaqueToken(6)}`,
          email,
          name,
          role: "super_admin",
          passwordHash: hashPassword(password),
          active: true,
          createdAt: ts,
          updatedAt: ts
        };
        db.adminUsers.push(user);
        addAudit(db, user, "BOOTSTRAP", user.email, "Initialized first super administrator");
        return user;
      });
      const token = issueAdminToken({
        userId: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
        expiresAt: Date.now() + SESSION_TTL_MS
      });
      res.status(201).json({
        token,
        user: sanitizeAdminUser(created),
        totpSetupRecommended: true
      });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/login", (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:login`, 10);
      const b = req.body ?? {};
      const email = optStr(b, "email", 120).toLowerCase();
      const password = reqStr(b, "password", 256);
      const envPw = process.env.ADMIN_PASSWORD;
      const envTotpSecret = (process.env.ADMIN_TOTP_SECRET || "").trim();
      if (envPw && envPw.length >= 8 && timingSafeStringMatch(password, envPw)) {
        const sessionBase = {
          userId: "env-super-admin",
          email: email || "admin@gbp007.office",
          name: "Office Super Admin",
          role: "super_admin",
          expiresAt: Date.now() + SESSION_TTL_MS
        };
        if (envTotpSecret) {
          const pendingToken = signToken({
            typ: "mfa",
            userId: sessionBase.userId,
            email: sessionBase.email,
            name: sessionBase.name,
            role: sessionBase.role,
            isEnvAdmin: true,
            expiresAt: Date.now() + PENDING_MFA_TTL_MS
          });
          res.json({
            mfaRequired: true,
            pendingToken,
            email: sessionBase.email
          });
          return;
        }
        const token2 = issueAdminToken(sessionBase);
        res.json({
          token: token2,
          user: {
            id: sessionBase.userId,
            email: sessionBase.email,
            name: sessionBase.name,
            role: sessionBase.role,
            active: true,
            totpEnabled: false
          }
        });
        return;
      }
      const db = readDb();
      const user = db.adminUsers.find(
        (u) => u.active && (email ? u.email === email : true)
      );
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: "Invalid credentials", code: "INVALID_CREDENTIALS" });
        return;
      }
      if (user.totpEnabled && user.totpSecret) {
        const pendingToken = signToken({
          typ: "mfa",
          userId: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          isEnvAdmin: false,
          expiresAt: Date.now() + PENDING_MFA_TTL_MS
        });
        res.json({
          mfaRequired: true,
          pendingToken,
          email: user.email
        });
        return;
      }
      const token = issueAdminToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        expiresAt: Date.now() + SESSION_TTL_MS
      });
      res.json({ token, user: sanitizeAdminUser(user) });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/login/verify-totp", async (req, res) => {
    try {
      checkRate(`${getClientIp(req)}:mfa`, 10);
      const b = req.body ?? {};
      const pendingToken = reqStr(b, "pendingToken", 1e3);
      const code = reqStr(b, "code", 32);
      const pending = verifySignedToken(pendingToken);
      if (!pending || pending.typ !== "mfa" || pending.expiresAt < Date.now()) {
        res.status(401).json({
          error: "Verification session expired. Please sign in again.",
          code: "MFA_EXPIRED"
        });
        return;
      }
      if (pending.isEnvAdmin) {
        const envTotpSecret = (process.env.ADMIN_TOTP_SECRET || "").trim();
        if (!envTotpSecret || !verifyTotpCode(envTotpSecret, code).valid) {
          res.status(401).json({
            error: "Invalid Google Authenticator code",
            code: "INVALID_TOTP"
          });
          return;
        }
        const session = {
          userId: pending.userId,
          email: pending.email,
          name: pending.name,
          role: pending.role,
          expiresAt: Date.now() + SESSION_TTL_MS
        };
        const token2 = issueAdminToken(session);
        res.json({
          token: token2,
          user: {
            id: session.userId,
            email: session.email,
            name: session.name,
            role: session.role,
            active: true,
            totpEnabled: true
          }
        });
        return;
      }
      const verifiedUser = await withTransaction((db) => {
        const user = db.adminUsers.find((u) => u.id === pending.userId && u.active);
        if (!user || !user.totpSecret || !user.totpEnabled) {
          throw Object.assign(new Error("Two-factor authentication unavailable"), {
            statusCode: 401
          });
        }
        const isSixDigits = /^\d{6}$/.test(code.replace(/\s+/g, ""));
        if (isSixDigits) {
          const check = verifyTotpCode(user.totpSecret, code, {
            lastUsedStep: user.totpLastStep
          });
          if (!check.valid || check.matchedStep === null) {
            throw Object.assign(new Error("Invalid or already-used Authenticator code"), {
              statusCode: 401
            });
          }
          user.totpLastStep = check.matchedStep;
          user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
          addAudit(db, user, "LOGIN_TOTP", user.email, "Signed in with Google Authenticator");
          return sanitizeAdminUser(user);
        }
        const norm = normalizeRecoveryCode(code);
        const hashes = user.recoveryCodeHashes || [];
        const matchIdx = hashes.findIndex((h) => verifyPassword(norm, h));
        if (norm.length !== 8 || matchIdx < 0) {
          throw Object.assign(new Error("Invalid Authenticator or recovery code"), {
            statusCode: 401
          });
        }
        hashes.splice(matchIdx, 1);
        user.recoveryCodeHashes = hashes;
        user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        addAudit(
          db,
          user,
          "LOGIN_RECOVERY",
          user.email,
          `Signed in with recovery code (${hashes.length} remaining)`
        );
        return sanitizeAdminUser(user);
      });
      const token = issueAdminToken({
        userId: verifiedUser.id,
        email: verifiedUser.email,
        name: verifiedUser.name,
        role: verifiedUser.role,
        expiresAt: Date.now() + SESSION_TTL_MS
      });
      res.json({ token, user: verifiedUser });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Verification failed" });
    }
  });
  api.post("/admin/totp/setup", requireRole("viewer"), async (req, res) => {
    try {
      if (req.admin.userId === "env-super-admin") {
        res.status(400).json({
          error: "Set ADMIN_TOTP_SECRET in server environment for the env super admin."
        });
        return;
      }
      const secret = generateTotpSecret(20);
      const otpauthUri = await withTransaction((db) => {
        const user = db.adminUsers.find((u) => u.id === req.admin.userId && u.active);
        if (!user) throw Object.assign(new Error("Account not found"), { statusCode: 404 });
        if (user.totpEnabled) {
          throw Object.assign(
            new Error("Google Authenticator is already enabled. Disable it first to reset."),
            { statusCode: 409 }
          );
        }
        user.totpSecret = secret;
        user.totpEnabled = false;
        user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        return buildOtpAuthUri(secret, user.email, "GBP007");
      });
      res.json({ secret, otpauthUri });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Unable to start 2FA setup" });
    }
  });
  api.post("/admin/totp/enable", requireRole("viewer"), async (req, res) => {
    try {
      if (req.admin.userId === "env-super-admin") {
        res.status(400).json({ error: "Managed by environment ADMIN_TOTP_SECRET." });
        return;
      }
      const b = req.body ?? {};
      const code = reqStr(b, "code", 16);
      const recoveryCodes = generateRecoveryCodes(8);
      const updatedUser = await withTransaction((db) => {
        const user = db.adminUsers.find((u) => u.id === req.admin.userId && u.active);
        if (!user || !user.totpSecret) {
          throw Object.assign(new Error("Start Google Authenticator setup first."), {
            statusCode: 400
          });
        }
        const check = verifyTotpCode(user.totpSecret, code);
        if (!check.valid || check.matchedStep === null) {
          throw Object.assign(new Error("Invalid 6-digit Google Authenticator code."), {
            statusCode: 400
          });
        }
        user.totpEnabled = true;
        user.totpLastStep = check.matchedStep;
        user.recoveryCodeHashes = recoveryCodes.map((c) => hashPassword(normalizeRecoveryCode(c)));
        user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        addAudit(db, user, "TOTP_ENABLED", user.email, "Enabled Google Authenticator 2FA");
        return sanitizeAdminUser(user);
      });
      res.json({ ok: true, user: updatedUser, recoveryCodes });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Unable to enable 2FA" });
    }
  });
  api.post("/admin/totp/disable", requireRole("viewer"), async (req, res) => {
    try {
      if (req.admin.userId === "env-super-admin") {
        res.status(400).json({ error: "Remove ADMIN_TOTP_SECRET in environment to disable." });
        return;
      }
      const b = req.body ?? {};
      const code = reqStr(b, "code", 32);
      const updatedUser = await withTransaction((db) => {
        const user = db.adminUsers.find((u) => u.id === req.admin.userId && u.active);
        if (!user || !user.totpEnabled || !user.totpSecret) {
          throw Object.assign(new Error("Two-factor authentication is not enabled."), {
            statusCode: 400
          });
        }
        const validTotp = verifyTotpCode(user.totpSecret, code).valid;
        const norm = normalizeRecoveryCode(code);
        const validRecovery = norm.length === 8 && (user.recoveryCodeHashes || []).some((h) => verifyPassword(norm, h));
        if (!validTotp && !validRecovery) {
          throw Object.assign(new Error("Enter a valid Authenticator or recovery code."), {
            statusCode: 401
          });
        }
        user.totpEnabled = false;
        user.totpSecret = void 0;
        user.totpLastStep = void 0;
        user.recoveryCodeHashes = [];
        user.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        addAudit(db, user, "TOTP_DISABLED", user.email, "Disabled Google Authenticator 2FA");
        return sanitizeAdminUser(user);
      });
      res.json({ ok: true, user: updatedUser });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Unable to disable 2FA" });
    }
  });
  api.get("/admin/session", requireRole("viewer"), (req, res) => {
    const db = readDb();
    const dbUser = db.adminUsers.find((u) => u.id === req.admin.userId);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      authenticated: true,
      user: dbUser ? sanitizeAdminUser(dbUser) : {
        id: req.admin.userId,
        email: req.admin.email,
        name: req.admin.name,
        role: req.admin.role,
        active: true,
        totpEnabled: Boolean(process.env.ADMIN_TOTP_SECRET)
      },
      expiresAt: req.admin.expiresAt
    });
  });
  api.get("/admin/health", requireRole("viewer"), (_req, res) => {
    const storage = getStorageInfo();
    const db = readDb();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      api: "Operational",
      database: storage.persistentConfigured ? storage.firebaseEnvConfigured ? "Configuration present (Firestore env vars set)" : "Operational (Persistent local disk)" : "Degraded (Ephemeral /tmp \u2014 configure persistent DB)",
      storageMode: storage.storageMode,
      appointmentsService: "Operational",
      complaintsService: "Operational",
      trackingService: "Operational",
      authentication: "Operational",
      twoFactor: "Google Authenticator (TOTP RFC 6238)",
      fileStorage: storage.isServerless ? "Configuration required (ephemeral /tmp)" : "Operational",
      notificationProvider: process.env.NOTIFY_URL?.startsWith("https://") && process.env.NOTIFY_TOKEN ? "Operational" : "Configuration required",
      otpProvider: process.env.OTP_WEBHOOK_URL ? "Operational" : "Configuration required",
      sessionSecretConfigured: Boolean(
        process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
      ),
      lastDbOperationAt: storage.lastDbOperationAt,
      counts: {
        sessions: db.darbarSessions.length,
        appointments: db.appointments.length,
        complaints: db.complaints.length,
        admins: db.adminUsers.length
      },
      version: "6.1.0"
    });
  });
  api.post("/admin/logout", requireRole("viewer"), (req, res) => {
    if (req.bearerToken) {
      activeSessions.delete(req.bearerToken);
      revokedTokenHashes.add(req.bearerToken);
    }
    res.json({ ok: true });
  });
  api.get("/admin/overview", requireRole("viewer"), (_req, res) => {
    const db = readDb();
    const now = Date.now();
    const sessions = db.darbarSessions.map((s) => toPublicSession(db, s));
    res.setHeader("Cache-Control", "no-store");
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
          process.env.NOTIFY_URL?.startsWith("https://") && process.env.NOTIFY_TOKEN
        ),
        envPasswordConfigured: Boolean(
          process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8
        ),
        serverTimeMs: now
      }
    });
  });
  api.get("/admin/attachment/:filename", requireRole("viewer"), (req, res) => {
    const fullPath = resolveAttachmentPath(String(req.params.filename || ""));
    if (!fullPath) {
      res.status(404).json({ error: "File not found" });
      return;
    }
    const ext = path2.extname(fullPath).toLowerCase();
    const mimeMap = {
      ".jpg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".pdf": "application/pdf"
    };
    res.setHeader("Content-Type", mimeMap[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.send(fs2.readFileSync(fullPath));
  });
  api.post("/admin/sessions", requireRole("office_admin"), async (req, res) => {
    try {
      const b = req.body ?? {};
      const id = b.id ? Number(b.id) : 0;
      const title = reqStr(b, "title", 140);
      const atDate = new Date(reqStr(b, "at", 40));
      const endDate = b.endAt ? new Date(reqStr(b, "endAt", 40)) : new Date(atDate.getTime() + 3 * 36e5);
      if (!Number.isFinite(atDate.getTime()) || !Number.isFinite(endDate.getTime())) {
        res.status(400).json({ error: "Invalid date/time" });
        return;
      }
      const venue = reqStr(b, "venue", 180);
      const address = optStr(b, "address", 300);
      const mapUrl = optStr(b, "mapUrl", 400);
      if (!isValidHttpUrl(mapUrl)) {
        res.status(400).json({ error: "Invalid map URL" });
        return;
      }
      const capacity = Number(b.capacity);
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 5e3) {
        res.status(400).json({ error: "Capacity must be 1\u20135000" });
        return;
      }
      const state = ["Draft", "Open", "Paused", "Closed", "Postponed", "Cancelled", "Completed"].includes(
        String(b.state)
      ) ? String(b.state) : "Draft";
      const regOpensAt = optStr(b, "regOpensAt", 40);
      const regClosesAt = optStr(b, "regClosesAt", 40);
      const instructions = optStr(b, "instructions", 800);
      const saved = await withTransaction((db) => {
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        if (id > 0) {
          const existing = db.darbarSessions.find((s) => s.id === id);
          if (!existing) {
            throw Object.assign(new Error("Session not found"), { statusCode: 404 });
          }
          const activeCount = db.appointments.filter(
            (a) => a.sessionId === id && a.status !== "Cancelled"
          ).length;
          if (capacity < activeCount) {
            throw Object.assign(
              new Error(`Capacity cannot be lower than ${activeCount} active bookings`),
              { statusCode: 409 }
            );
          }
          const rescheduled = existing.at !== atDate.toISOString() || existing.venue !== venue;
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
          if (rescheduled || state === "Cancelled") {
            for (const a of db.appointments) {
              if (a.sessionId === id && a.status !== "Cancelled") {
                if (state === "Cancelled") {
                  a.status = "Cancelled";
                  a.updates.push({
                    at: ts,
                    status: "Cancelled",
                    note: "Session cancelled by office.",
                    actor: req.admin.name
                  });
                } else {
                  a.updates.push({
                    at: ts,
                    status: a.status,
                    note: "Session date, time, or venue updated.",
                    actor: req.admin.name
                  });
                }
                a.updatedAt = ts;
                queueNotification(db, {
                  ref: a.ref,
                  status: state === "Cancelled" ? "Cancelled" : "Rescheduled",
                  phone: a.phone,
                  lang: a.lang,
                  token: a.token,
                  sessionAt: existing.at,
                  venue: existing.venue,
                  notifyConsent: a.notifyConsent
                });
              }
            }
          }
          addAudit(
            db,
            { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
            "SESSION_UPDATED",
            `session-${id}`,
            `Updated "${title}" (${state}, cap ${capacity})`
          );
          return toPublicSession(db, existing);
        }
        const newSession = {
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
          updatedAt: ts
        };
        db.darbarSessions.push(newSession);
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          "SESSION_CREATED",
          `session-${newSession.id}`,
          `Created "${title}" (${state}, cap ${capacity})`
        );
        return toPublicSession(db, newSession);
      });
      res.json(saved);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/appointments/update", requireRole("staff"), async (req, res) => {
    try {
      const b = req.body ?? {};
      const ref = reqStr(b, "ref", 40).toUpperCase();
      const status = reqStr(b, "status", 30);
      const validStatuses = [
        "Booked",
        "Checked in",
        "Waiting",
        "Called",
        "In meeting",
        "Completed",
        "Absent",
        "Cancelled"
      ];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: "Invalid appointment status" });
        return;
      }
      const note = optStr(b, "note", 600);
      const internalNote = optStr(b, "internalNote", 600);
      const assignedOfficer = optStr(b, "assignedOfficer", 80);
      const updated = await withTransaction((db) => {
        const appt = db.appointments.find((a) => a.ref === ref);
        if (!appt) {
          throw Object.assign(new Error("Appointment not found"), { statusCode: 404 });
        }
        const session = db.darbarSessions.find((s) => s.id === appt.sessionId);
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        const statusChanged = appt.status !== status;
        appt.status = status;
        if (assignedOfficer !== "") appt.assignedOfficer = assignedOfficer;
        if (statusChanged || note) {
          appt.updates.push({ at: ts, status, note, actor: req.admin.name });
        }
        if (internalNote) {
          appt.internalNotes.push({
            id: `note-${generateOpaqueToken(4)}`,
            at: ts,
            actor: req.admin.name,
            note: internalNote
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
            notifyConsent: appt.notifyConsent
          });
        }
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          "APPOINTMENT_UPDATED",
          ref,
          `Status -> ${status}${note ? " (with public note)" : ""}${internalNote ? " (internal note)" : ""}`
        );
        return appt;
      });
      res.json(updated);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/appointments/walkin", requireRole("staff"), async (req, res) => {
    try {
      const b = req.body ?? {};
      const sessionId = Number(b.sessionId);
      const name = reqStr(b, "name", 90);
      const phone = validatePhone(reqStr(b, "phone", 16));
      const area = reqStr(b, "area", 160);
      const category = optStr(b, "category", 80) || "Other";
      const subject = optStr(b, "subject", 140) || "Walk-in visit";
      const issue = optStr(b, "issue", 1800) || subject;
      const lang = validateLang(b.lang);
      const appt = await withTransaction((db) => {
        const session = db.darbarSessions.find((s) => s.id === sessionId);
        if (!session) throw Object.assign(new Error("Session not found"), { statusCode: 404 });
        const activeCount = db.appointments.filter(
          (a) => a.sessionId === sessionId && a.status !== "Cancelled"
        ).length;
        if (activeCount >= session.capacity) {
          throw Object.assign(new Error("Session capacity full"), { statusCode: 409 });
        }
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        const ref = generateReference("JD", db.nextAppointmentNum++);
        session.seq += 1;
        const created = {
          id: `apt-${generateOpaqueToken(8)}`,
          ref,
          verifyToken: generateOpaqueToken(16),
          sessionId,
          token: session.seq,
          name,
          phone,
          email: "",
          area,
          ward: "18",
          category,
          subject,
          issue,
          lang,
          status: "Checked in",
          assignedOfficer: req.admin.name,
          consent: true,
          notifyConsent: false,
          updates: [{ at: ts, status: "Checked in", note: "Walk-in registration", actor: req.admin.name }],
          internalNotes: [],
          attachments: [],
          createdAt: ts,
          updatedAt: ts
        };
        db.appointments.unshift(created);
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          "WALKIN_CREATED",
          ref,
          `Walk-in token #${created.token} for ${session.title}`
        );
        return created;
      });
      res.status(201).json(appt);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/complaints/update", requireRole("staff"), async (req, res) => {
    try {
      const b = req.body ?? {};
      const ref = reqStr(b, "ref", 40).toUpperCase();
      const status = reqStr(b, "status", 30);
      const validStatuses = [
        "Received",
        "Review",
        "Assigned",
        "Forwarded",
        "Progress",
        "InfoRequired",
        "Resolved",
        "Closed",
        "Reopened"
      ];
      if (!validStatuses.includes(status)) {
        res.status(400).json({ error: "Invalid complaint status" });
        return;
      }
      const note = optStr(b, "note", 800);
      const internalNote = optStr(b, "internalNote", 800);
      const departmentId = optStr(b, "departmentId", 40);
      const assignedStaffId = optStr(b, "assignedStaffId", 40);
      const externalRef = optStr(b, "externalRef", 80);
      const expectedDate = optStr(b, "expectedDate", 30);
      const priority = ["Low", "Normal", "High", "Urgent"].includes(String(b.priority)) ? String(b.priority) : "";
      let resPhotoMeta = null;
      if (b.resolutionPhoto && typeof b.resolutionPhoto === "object") {
        resPhotoMeta = saveValidatedAttachment(
          b.resolutionPhoto,
          "resolution"
        );
      }
      const updated = await withTransaction((db) => {
        const cmp = db.complaints.find((c) => c.ref === ref);
        if (!cmp) throw Object.assign(new Error("Complaint not found"), { statusCode: 404 });
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        const statusChanged = cmp.status !== status;
        cmp.status = status;
        if (Object.hasOwn(b, "departmentId")) cmp.departmentId = departmentId;
        if (Object.hasOwn(b, "assignedStaffId")) cmp.assignedStaffId = assignedStaffId;
        if (externalRef) cmp.externalRef = externalRef;
        if (expectedDate) cmp.expectedDate = expectedDate;
        if (priority) cmp.priority = priority;
        if (resPhotoMeta) cmp.resolutionPhotos.push(resPhotoMeta);
        if (statusChanged || note) {
          cmp.updates.push({ at: ts, status, note, actor: req.admin.name });
        }
        if (internalNote) {
          cmp.internalNotes.push({
            id: `note-${generateOpaqueToken(4)}`,
            at: ts,
            actor: req.admin.name,
            note: internalNote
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
            notifyConsent: cmp.notifyConsent
          });
        }
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          "COMPLAINT_UPDATED",
          ref,
          `Status -> ${status}${priority ? `, priority ${priority}` : ""}`
        );
        return cmp;
      });
      res.json(updated);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/appointments/convert", requireRole("staff"), async (req, res) => {
    try {
      const ref = reqStr(req.body ?? {}, "ref", 40).toUpperCase();
      const created = await withTransaction((db) => {
        const appt = db.appointments.find((a) => a.ref === ref);
        if (!appt) throw Object.assign(new Error("Appointment not found"), { statusCode: 404 });
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        const cmpRef = generateReference("GR", db.nextComplaintNum++);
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
          landmark: "",
          latLng: "",
          municipalRef: "",
          externalRef: appt.ref,
          lang: appt.lang,
          status: "Received",
          priority: "Normal",
          departmentId: "",
          assignedStaffId: "",
          expectedDate: "",
          followUpDate: "",
          rating: null,
          feedback: "",
          consent: true,
          notifyConsent: appt.notifyConsent,
          updates: [
            { at: ts, status: "Received", note: `Converted from appointment ${appt.ref}`, actor: req.admin.name }
          ],
          internalNotes: [],
          attachments: [...appt.attachments],
          resolutionPhotos: [],
          createdAt: ts,
          updatedAt: ts
        };
        db.complaints.unshift(cmp);
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          "APPT_CONVERTED",
          appt.ref,
          `Converted to complaint ${cmpRef}`
        );
        return cmp;
      });
      res.status(201).json(created);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/departments", requireRole("office_admin"), async (req, res) => {
    try {
      const b = req.body ?? {};
      const id = optStr(b, "id", 40);
      const name = reqStr(b, "name", 80);
      const contactName = optStr(b, "contactName", 80);
      const internalEmail = optStr(b, "internalEmail", 120);
      const followUpDays = Math.max(1, Math.min(90, Number(b.followUpDays) || 7));
      const active = b.active !== false;
      const saved = await withTransaction((db) => {
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        if (id) {
          const existing = db.departments.find((d) => d.id === id);
          if (!existing) throw Object.assign(new Error("Department not found"), { statusCode: 404 });
          existing.name = name;
          existing.contactName = contactName;
          existing.internalEmail = internalEmail;
          existing.followUpDays = followUpDays;
          existing.active = active;
          existing.updatedAt = ts;
          addAudit(
            db,
            { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
            "DEPT_UPDATED",
            id,
            `Updated department "${name}"`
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
          updatedAt: ts
        };
        db.departments.push(created);
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          "DEPT_CREATED",
          created.id,
          `Created department "${name}"`
        );
        return created;
      });
      res.json(saved);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/team", requireRole("super_admin"), async (req, res) => {
    try {
      const b = req.body ?? {};
      const name = reqStr(b, "name", 80);
      const email = reqStr(b, "email", 120).toLowerCase();
      const role = reqStr(b, "role", 20);
      if (!["super_admin", "office_admin", "staff", "viewer"].includes(role)) {
        res.status(400).json({ error: "Invalid role" });
        return;
      }
      const password = reqStr(b, "password", 256, 12);
      const saved = await withTransaction((db) => {
        if (db.adminUsers.some((u) => u.email === email)) {
          throw Object.assign(new Error("Email already exists"), { statusCode: 409 });
        }
        const ts = (/* @__PURE__ */ new Date()).toISOString();
        const user = {
          id: `usr-${generateOpaqueToken(6)}`,
          email,
          name,
          role,
          passwordHash: hashPassword(password),
          active: true,
          createdAt: ts,
          updatedAt: ts
        };
        db.adminUsers.push(user);
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          "TEAM_ADDED",
          email,
          `Added ${role} account`
        );
        return sanitizeAdminUser(user);
      });
      res.status(201).json(saved);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/team/revoke", requireRole("super_admin"), async (req, res) => {
    try {
      const id = reqStr(req.body ?? {}, "id", 40);
      const active = Boolean((req.body ?? {}).active);
      await withTransaction((db) => {
        const u = db.adminUsers.find((x) => x.id === id);
        if (!u) throw Object.assign(new Error("User not found"), { statusCode: 404 });
        u.active = active;
        u.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          active ? "TEAM_RESTORED" : "TEAM_REVOKED",
          u.email,
          `Account active=${active}`
        );
      });
      res.json({ ok: true });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/settings", requireRole("super_admin"), async (req, res) => {
    try {
      const b = req.body ?? {};
      const instagramUrl = optStr(b, "instagramUrl", 300);
      const mapUrl = optStr(b, "mapUrl", 400);
      if (!isValidHttpUrl(instagramUrl) || !isValidHttpUrl(mapUrl)) {
        res.status(400).json({ error: "Invalid URL" });
        return;
      }
      const saved = await withTransaction((db) => {
        db.publicSettings = {
          officeAddress: optStr(b, "officeAddress", 300),
          officePhone: optStr(b, "officePhone", 40),
          officeEmail: optStr(b, "officeEmail", 120),
          officeHours: optStr(b, "officeHours", 160),
          publicNotice: optStr(b, "publicNotice", 500),
          instagramUrl: instagramUrl || db.publicSettings.instagramUrl,
          mapUrl: mapUrl || db.publicSettings.mapUrl,
          registrationEnabled: b.registrationEnabled !== false,
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        addAudit(
          db,
          { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
          "SETTINGS_UPDATED",
          "publicSettings",
          "Updated constituency office operational settings"
        );
        return db.publicSettings;
      });
      res.json(saved);
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.post("/admin/notifications/retry", requireRole("office_admin"), async (req, res) => {
    try {
      const id = reqStr(req.body ?? {}, "id", 40);
      const hasWebhook = Boolean(
        process.env.NOTIFY_URL?.startsWith("https://") && process.env.NOTIFY_TOKEN
      );
      await withTransaction((db) => {
        const item = db.notificationQueue.find((n) => n.id === id);
        if (!item) throw Object.assign(new Error("Notification not found"), { statusCode: 404 });
        item.tries = 0;
        item.dueAt = Date.now();
        item.state = hasWebhook ? "queued" : "unconfigured";
        item.lastError = hasWebhook ? "" : "Notification webhook not configured";
        item.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      });
      res.json({ ok: true });
    } catch (err) {
      const e = err;
      res.status(e.statusCode || 500).json({ error: e.message || "Server error" });
    }
  });
  api.get("/admin/export/:kind", requireRole("office_admin"), async (req, res) => {
    const kind = String(req.params.kind || "");
    const db = readDb();
    let lines = [];
    if (kind === "appointments") {
      lines = [
        ["Ref", "Token", "Session", "Name", "Phone", "Area", "Category", "Status", "Created"].map(csvCell).join(","),
        ...db.appointments.map((a) => {
          const s = db.darbarSessions.find((x) => x.id === a.sessionId);
          return [a.ref, a.token, s?.title ?? "", a.name, a.phone, a.area, a.category, a.status, a.createdAt].map(csvCell).join(",");
        })
      ];
    } else if (kind === "complaints") {
      lines = [
        ["Ref", "Name", "Phone", "Category", "Subject", "Area", "Priority", "Department", "Status", "Created"].map(csvCell).join(","),
        ...db.complaints.map((c) => {
          const d = db.departments.find((x) => x.id === c.departmentId);
          return [c.ref, c.name, c.phone, c.category, c.subject, c.area, c.priority, d?.name ?? "", c.status, c.createdAt].map(csvCell).join(",");
        })
      ];
    } else {
      res.status(400).json({ error: "Unknown export type" });
      return;
    }
    await withTransaction((draft) => {
      addAudit(
        draft,
        { id: req.admin.userId, name: req.admin.name, role: req.admin.role },
        "REPORT_EXPORTED",
        kind,
        `Exported ${kind} CSV (${lines.length - 1} rows)`
      );
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="gbp007-${kind}.csv"`);
    res.send("\uFEFF" + lines.join("\r\n"));
  });
  api.use((req, res) => {
    res.status(404).json({
      error: `API route not found: ${req.method} /api${req.path}`,
      code: "ROUTE_NOT_FOUND"
    });
  });
  app.use("/api", api);
  app.use((err, _req, res, _next) => {
    const requestId = `req-${randomBytes3(6).toString("hex")}`;
    const e = err;
    const status = e.statusCode || (e.type === "entity.too.large" ? 413 : 500);
    console.error(`[${requestId}]`, e.message || err);
    res.status(status).json({
      error: status === 413 ? "Uploaded payload is too large" : status >= 500 ? "Server error. Please try again." : e.message || "Request failed",
      code: status >= 500 ? "SERVER_ERROR" : "REQUEST_ERROR",
      requestId
    });
  });
  return app;
}

// server.ts
var PORT = Number(process.env.PORT || 3e3);
async function startServer() {
  const app = createApiApp();
  startNotificationDispatcher();
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
const sheetsMap = new Map();
export class ErrorOverlay extends HTMLElement {}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
`.trim());
    });
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path3.resolve(process.cwd(), "dist");
    app.use(express2.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distDir, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`GBP007 server running on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
