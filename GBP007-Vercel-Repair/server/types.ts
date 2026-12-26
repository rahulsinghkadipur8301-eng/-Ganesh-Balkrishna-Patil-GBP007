export type AdminRole = 'super_admin' | 'office_admin' | 'staff' | 'viewer';

export type SessionState =
  | 'Draft'
  | 'Open'
  | 'Paused'
  | 'Closed'
  | 'Postponed'
  | 'Cancelled'
  | 'Completed';

export type AppointmentStatus =
  | 'Booked'
  | 'Checked in'
  | 'Waiting'
  | 'Called'
  | 'In meeting'
  | 'Completed'
  | 'Absent'
  | 'Cancelled';

export type ComplaintStatus =
  | 'Received'
  | 'Review'
  | 'Assigned'
  | 'Forwarded'
  | 'Progress'
  | 'InfoRequired'
  | 'Resolved'
  | 'Closed'
  | 'Reopened';

export type PriorityLevel = 'Low' | 'Normal' | 'High' | 'Urgent';

export type LangCode = 'mr' | 'hi' | 'en';

export interface StatusUpdate {
  at: string;
  status: string;
  note: string;
  actor?: string;
}

export interface InternalNote {
  id: string;
  at: string;
  actor: string;
  note: string;
}

export interface AttachmentMeta {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  kind: 'evidence' | 'resolution';
  uploadedAt: string;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  passwordHash: string;
  active: boolean;
  totpSecret?: string;
  totpEnabled?: boolean;
  totpLastStep?: number;
  recoveryCodeHashes?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DarbarSession {
  id: number;
  title: string;
  at: string; // UTC ISO string
  endAt: string; // UTC ISO string
  venue: string;
  address: string;
  mapUrl: string;
  capacity: number;
  seq: number;
  regOpensAt: string;
  regClosesAt: string;
  state: SessionState;
  instructions: string;
  createdAt: string;
  updatedAt: string;
}

export interface DarbarSessionPublic extends Omit<DarbarSession, 'seq'> {
  available: number;
  bookedCount: number;
}

export interface AppointmentRecord {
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
  lang: LangCode;
  status: AppointmentStatus;
  assignedOfficer: string;
  consent: boolean;
  notifyConsent: boolean;
  idempotencyKey?: string;
  updates: StatusUpdate[];
  internalNotes: InternalNote[];
  attachments: AttachmentMeta[];
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintRecord {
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
  lang: LangCode;
  status: ComplaintStatus;
  priority: PriorityLevel;
  departmentId: string;
  assignedStaffId: string;
  expectedDate: string;
  followUpDate: string;
  rating: number | null;
  feedback: string;
  consent: boolean;
  notifyConsent: boolean;
  idempotencyKey?: string;
  updates: StatusUpdate[];
  internalNotes: InternalNote[];
  attachments: AttachmentMeta[];
  resolutionPhotos: AttachmentMeta[];
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentRecord {
  id: string;
  name: string;
  contactName: string;
  internalEmail: string;
  followUpDays: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationQueueItem {
  id: string;
  eventId: string;
  ref: string;
  status: string;
  phone: string;
  lang: LangCode;
  token: number | null;
  sessionAt: string | null;
  venue: string | null;
  tries: number;
  dueAt: number;
  state: 'queued' | 'accepted' | 'failed' | 'unconfigured';
  lastError: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  role: AdminRole;
  action: string;
  target: string;
  summary: string;
}

export interface PublicSettings {
  officeAddress: string;
  officePhone: string;
  officeEmail: string;
  officeHours: string;
  publicNotice: string;
  instagramUrl: string;
  mapUrl: string;
  registrationEnabled: boolean;
  updatedAt: string;
}

export interface OfficeDatabase {
  version: number;
  nextSessionId: number;
  nextAppointmentNum: number;
  nextComplaintNum: number;
  adminUsers: AdminUserRecord[];
  darbarSessions: DarbarSession[];
  appointments: AppointmentRecord[];
  complaints: ComplaintRecord[];
  departments: DepartmentRecord[];
  notificationQueue: NotificationQueueItem[];
  auditLogs: AuditLogEntry[];
  publicSettings: PublicSettings;
}
