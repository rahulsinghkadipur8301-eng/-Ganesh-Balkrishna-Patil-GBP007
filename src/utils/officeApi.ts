import type { LangIndex } from '../data/gbpContent';

export interface PublicSettings {
  officeAddress: string;
  officePhone: string;
  officeEmail: string;
  officeHours: string;
  publicNotice: string;
  instagramUrl: string;
  mapUrl: string;
  registrationEnabled: boolean;
  updatedAt?: string;
  otpConfigured?: boolean;
  notifyConfigured?: boolean;
}

export type SessionState =
  | 'Draft'
  | 'Open'
  | 'Paused'
  | 'Closed'
  | 'Postponed'
  | 'Cancelled'
  | 'Completed';

export interface DarbarSessionPublic {
  id: number;
  title: string;
  at: string;
  endAt: string;
  venue: string;
  address: string;
  mapUrl: string;
  capacity: number;
  bookedCount: number;
  available: number;
  nextTokenPreview?: number;
  regOpensAt: string;
  regClosesAt: string;
  state: SessionState;
  instructions: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecordUpdateItem {
  at: string;
  status: string;
  note: string;
  actor?: string;
}

export interface CitizenAppointment {
  type: 'appointment';
  ref: string;
  verifyToken: string;
  token: number;
  tokenCode?: string;
  status: string;
  category: string;
  subject: string;
  sessionId: number;
  sessionTitle?: string;
  at: string;
  endAt: string;
  venue: string;
  address: string;
  mapUrl: string;
  aheadCount?: number;
  queuePosition?: number | null;
  estimatedWaitMins?: number;
  nowServingToken?: number | null;
  updates: RecordUpdateItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PublicTokenEntry {
  ref: string;
  token: number;
  tokenCode: string;
  verifyToken: string;
  status: string;
  category: string;
  sessionId: number;
  sessionTitle: string;
  at: string;
  endAt: string;
  venue: string;
  address: string;
  mapUrl: string;
  aheadCount: number;
  queuePosition: number | null;
  estimatedWaitMins: number;
  nowServingToken: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TokenSearchResponse {
  tokens: PublicTokenEntry[];
  totalMatches: number;
  sessions: Array<{
    id: number;
    title: string;
    at: string;
    state: string;
    venue: string;
  }>;
  summary: {
    totalBooked: number;
    nowServingToken: number | null;
    nowServingCode: string | null;
    nextToken: number | null;
    nextTokenCode: string | null;
    waitingCount: number;
    completedCount: number;
  };
}

export interface VerifyPassResult {
  valid: boolean;
  ref?: string;
  token?: number;
  tokenCode?: string;
  status?: string;
  category?: string;
  sessionTitle?: string;
  at?: string;
  endAt?: string;
  venue?: string;
  address?: string;
  mapUrl?: string;
  aheadCount?: number;
  queuePosition?: number | null;
  estimatedWaitMins?: number;
  nowServingToken?: number | null;
  updatedAt?: string;
  updates?: Array<{ at: string; status: string }>;
}

export interface DisplayPayload {
  session: {
    id?: number;
    title: string;
    at: string;
    endAt: string;
    venue: string;
    instructions: string;
    state: string;
    capacity?: number;
  } | null;
  currentToken: number | null;
  currentTokenCode?: string | null;
  currentStatus?: string | null;
  nextToken: number | null;
  nextTokenCode?: string | null;
  waitingCount: number;
  checkedInCount?: number;
  completedCount?: number;
  totalBooked?: number;
  avgWaitMins?: number;
  upcomingTokens?: Array<{
    token: number;
    tokenCode: string;
    ref: string;
    category: string;
    status: string;
    verifyToken: string;
    aheadCount: number;
    estimatedWaitMins: number;
  }>;
}

export interface CitizenResolutionPhoto {
  id: string;
  filename: string;
  mimeType: string;
}

export interface CitizenComplaint {
  type: 'complaint';
  ref: string;
  status: string;
  category: string;
  subject: string;
  area: string;
  departmentName: string;
  externalRef: string;
  expectedDate: string;
  rating: number | null;
  feedback: string;
  updates: RecordUpdateItem[];
  resolutionPhotos: CitizenResolutionPhoto[];
  createdAt: string;
  updatedAt: string;
}

export type TrackedRecord = CitizenAppointment | CitizenComplaint;

export interface ScheduleResponse {
  sessions: DarbarSessionPublic[];
  registrationEnabled: boolean;
  otpConfigured: boolean;
}

const API_BASE = (() => {
  const raw = String(import.meta.env.VITE_API_BASE_URL || '').trim();
  return raw ? raw.replace(/\/+$/, '') : '';
})();

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20_000);
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw Object.assign(
      new Error(
        isAbort
          ? 'The server took too long to respond. Please try again.'
          : 'Unable to reach the server. Check your internet connection and retry.',
      ),
      { status: 0, code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR' },
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  const looksLikeHtml =
    contentType.includes('text/html') || /^\s*<!doctype html/i.test(text) || /^\s*<html/i.test(text);

  if (looksLikeHtml) {
    throw Object.assign(
      new Error('The API service is temporarily unavailable. Please try again later.'),
      { status: res.status || 503, code: 'HTML_RESPONSE' },
    );
  }

  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
    const errMsg =
      obj && typeof obj.error === 'string' && obj.error
        ? obj.error
        : res.status === 404
          ? 'Requested service or record was not found.'
          : res.status >= 500
            ? 'Server temporarily unavailable. Please try again.'
            : `Request failed (${res.status})`;
    throw Object.assign(new Error(errMsg), {
      status: res.status,
      code: obj && typeof obj.code === 'string' ? obj.code : undefined,
      requestId: obj && typeof obj.requestId === 'string' ? obj.requestId : undefined,
    });
  }
  return data as T;
}

export function formatIstDateTime(iso: string, lang: LangIndex = 0): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const locale = lang === 0 ? 'mr-IN' : lang === 1 ? 'hi-IN' : 'en-IN';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  }
}

export function formatIstShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return d.toLocaleString('en-IN');
  }
}

export function formatIcsDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function downloadCalendarIcs(appt: CitizenAppointment): void {
  if (!appt.at) return;
  const start = formatIcsDate(appt.at);
  const endIso =
    appt.endAt ||
    new Date(new Date(appt.at).getTime() + 60 * 60 * 1000).toISOString();
  const end = formatIcsDate(endIso);
  const esc = (s: string) =>
    s
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GBP007//Janata Darbar//EN',
    'BEGIN:VEVENT',
    `UID:${appt.ref}@gbp007.local`,
    `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${esc(`Janata Darbar - Token #${appt.token} (${appt.ref})`)}`,
    `LOCATION:${esc([appt.venue, appt.address].filter(Boolean).join(', '))}`,
    `DESCRIPTION:${esc(`Reference: ${appt.ref}\nToken: #${appt.token}\nCategory: ${appt.category}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${appt.ref}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface EncodedUpload {
  name: string;
  mimeType: string;
  dataBase64: string;
  previewUrl?: string;
}

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export async function encodeUploadFile(file: File): Promise<EncodedUpload> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Only JPG, PNG, WebP images or PDF files are allowed.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error(`${file.name} exceeds the 2 MB file size limit.`);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const dataBase64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        name: file.name,
        mimeType: file.type,
        dataBase64,
        previewUrl: file.type.startsWith('image/') ? result : undefined,
      });
    };
    reader.readAsDataURL(file);
  });
}

const MY_REFS_KEY = 'gbpMyRefs';

export interface SavedRefEntry {
  ref: string;
  type: 'appointment' | 'complaint';
  phoneLast4: string;
  createdAt: string;
}

export function loadSavedRefs(): SavedRefEntry[] {
  try {
    const raw = localStorage.getItem(MY_REFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 20);
  } catch {
    return [];
  }
}

export function saveRefLocally(entry: SavedRefEntry): void {
  try {
    const prev = loadSavedRefs().filter((e) => e.ref !== entry.ref);
    localStorage.setItem(MY_REFS_KEY, JSON.stringify([entry, ...prev].slice(0, 20)));
  } catch {
    // Ignore storage errors
  }
}

export function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function formatTokenCode(token: number): string {
  return `JD-${String(token).padStart(3, '0')}`;
}

export function extractVerifyToken(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const match = s.match(/\/verify\/([a-f0-9]{24,64})/i);
  if (match) return match[1].toLowerCase();
  if (/^[a-f0-9]{24,64}$/i.test(s)) return s.toLowerCase();
  return null;
}

export interface TokenPassCardInput {
  token: number;
  tokenCode?: string;
  ref: string;
  status: string;
  category?: string;
  sessionTitle?: string;
  at?: string;
  venue?: string;
  verifyUrl: string;
  qrDataUrl: string;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function downloadTokenPassPng(pass: TokenPassCardInput): Promise<void> {
  const W = 800;
  const H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background cream card
  ctx.fillStyle = '#fffaf2';
  ctx.fillRect(0, 0, W, H);

  // Outer border
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 28);
  ctx.strokeStyle = '#d6c3a8';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Navy header band
  ctx.save();
  drawRoundedRect(ctx, 24, 24, W - 48, 168, 28);
  ctx.clip();
  ctx.fillStyle = '#0b2239';
  ctx.fillRect(24, 24, W - 48, 168);
  ctx.fillStyle = '#e0701b';
  ctx.fillRect(24, 180, W - 48, 12);
  ctx.restore();

  // Header brand copy
  ctx.fillStyle = '#ffba69';
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('WARD 18 · VASAI EAST', 64, 82);

  ctx.fillStyle = '#fffaf2';
  ctx.font = '900 44px Georgia, serif';
  ctx.fillText('GBP', 64, 134);
  ctx.fillStyle = '#e0701b';
  ctx.fillText('007', 166, 134);

  ctx.fillStyle = '#d8e1eb';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('Janata Darbar Digital Token Pass', 64, 166);

  // Status pill top right
  const statusText = (pass.status || 'Booked').toUpperCase();
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  const stW = Math.max(130, ctx.measureText(statusText).width + 38);
  drawRoundedRect(ctx, W - 64 - stW, 74, stW, 44, 22);
  ctx.fillStyle =
    pass.status === 'Cancelled'
      ? '#fdecec'
      : pass.status === 'In meeting' || pass.status === 'Called'
        ? '#ffebd2'
        : '#d9f3e4';
  ctx.fill();
  ctx.fillStyle =
    pass.status === 'Cancelled'
      ? '#821712'
      : pass.status === 'In meeting' || pass.status === 'Called'
        ? '#9e4006'
        : '#125832';
  ctx.textAlign = 'center';
  ctx.fillText(statusText, W - 64 - stW / 2, 102);
  ctx.textAlign = 'left';

  // Highlight Token Box
  drawRoundedRect(ctx, 64, 228, W - 128, 178, 22);
  ctx.fillStyle = '#fff5e6';
  ctx.fill();
  ctx.strokeStyle = '#d69d5c';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#9e4006';
  ctx.font = '800 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('TOKEN NUMBER', 98, 272);
  ctx.fillStyle = '#0b2239';
  ctx.font = '900 76px system-ui, -apple-system, sans-serif';
  ctx.fillText(`#${pass.token}`, 98, 354);

  const tokenCode = pass.tokenCode || formatTokenCode(pass.token);
  ctx.fillStyle = '#bf4c09';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(tokenCode, 100, 386);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#9e4006';
  ctx.font = '800 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('REFERENCE ID', W - 98, 272);
  ctx.fillStyle = '#0b2239';
  ctx.font = '800 28px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(pass.ref, W - 98, 326);
  ctx.fillStyle = '#4f6478';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  if (pass.category) {
    ctx.fillText(pass.category.slice(0, 28), W - 98, 366);
  }
  ctx.textAlign = 'left';

  // Details lines
  let y = 456;
  const writeRow = (label: string, val: string) => {
    ctx.fillStyle = '#5c7084';
    ctx.font = '700 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(label, 68, y);
    ctx.fillStyle = '#102a43';
    ctx.font = '600 21px system-ui, -apple-system, sans-serif';
    ctx.fillText(val.slice(0, 44), 240, y);
    y += 42;
  };
  if (pass.sessionTitle) writeRow('SESSION', pass.sessionTitle);
  if (pass.at) writeRow('DATE & TIME', formatIstShort(pass.at));
  if (pass.venue) writeRow('VENUE', pass.venue);

  // QR Container
  const qrSize = 310;
  const qrX = (W - qrSize) / 2;
  const qrY = Math.max(y + 18, 592);
  drawRoundedRect(ctx, qrX - 24, qrY - 24, qrSize + 48, qrSize + 48, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#d9cbb6';
  ctx.lineWidth = 2;
  ctx.stroke();

  try {
    const qrImg = await loadImg(pass.qrDataUrl);
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  } catch {
    ctx.fillStyle = '#102a43';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('QR Pass Ready', W / 2, qrY + qrSize / 2);
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#102a43';
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('Scan at the Janata Darbar desk for instant verification', W / 2, qrY + qrSize + 60);
  ctx.fillStyle = '#617488';
  ctx.font = '500 14px ui-monospace, SFMono-Regular, monospace';
  const shortUrl = pass.verifyUrl.length > 62 ? `${pass.verifyUrl.slice(0, 59)}...` : pass.verifyUrl;
  ctx.fillText(shortUrl, W / 2, qrY + qrSize + 88);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `GBP007-Token-${pass.token}-${pass.ref}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

