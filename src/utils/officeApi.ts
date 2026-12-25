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
  status: string;
  category: string;
  subject: string;
  sessionId: number;
  at: string;
  endAt: string;
  venue: string;
  address: string;
  mapUrl: string;
  updates: RecordUpdateItem[];
  createdAt: string;
  updatedAt: string;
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
