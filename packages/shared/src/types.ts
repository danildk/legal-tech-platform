// Доменные типы LegalTech-платформы.
// Источник истины — схемы БД (packages/db/prisma/schema.prisma) и ответы
// микросервисов. Типы соответствуют фактическим ответам API (проверено
// по контроллерам: apps/backend/*/src/modules/**/**.controller.ts).

// --- Auth / Identity ---------------------------------------------------------

export type MemberRole = 'ADMIN' | 'MEMBER';

/** Пользователь из JWT-пейлоадов и ответов /api/auth/* и /api/users/me. */
export interface User {
  id: string;
  email: string;
  fullName: string | null;
  orgId: string | null;
  role: MemberRole | null;
}

/** Пользователь без fullName — форма ответа /api/auth/login|refresh|me. */
export interface AuthUser {
  id: string;
  email: string;
  orgId: string | null;
  role: MemberRole | null;
}

export interface LoginResponse {
  accessToken: string;
  /** Приходит и в теле, и в httpOnly cookie (cookie имеет приоритет). */
  refreshToken: string;
  user: AuthUser;
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface RegisterResponse {
  userId: string;
  email: string;
}

export interface MeResponse {
  user: User;
}

// --- Organization --------------------------------------------------------------

export interface Organization {
  id: string;
  name: string;
  /** Ключ виден только ADMIN; у MEMBER поле отсутствует (undefined). */
  apiKey?: string;
  role: MemberRole;
}

export interface OrgMember {
  userId: string;
  email: string;
  fullName: string | null;
  role: MemberRole;
}

// --- Cases ---------------------------------------------------------------------

export const CASE_TYPES = ['personal', 'corporate'] as const;
export type CaseType = (typeof CASE_TYPES)[number];

export const CASE_STATUSES = ['new', 'in_progress', 'paused', 'completed'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

/** Счётчики связанных сущностей (Prisma _count в ответах case-сервиса). */
export interface CaseCounters {
  documents: number;
  agreements: number;
  tasks: number;
}

export interface Case {
  id: string;
  title: string;
  type: CaseType;
  status: CaseStatus;
  notes: string | null;
  userId: string;
  orgId: string | null;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
  _count: CaseCounters;
}

export interface Folder {
  id: string;
  name: string;
  userId: string;
  createdAt: string;
}

export interface Document {
  id: string;
  caseId: string;
  fileName: string;
  /** Относительный путь отдачи: /api/cases/{caseId}/documents/{id}. */
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  createdAt: string;
}

// --- Agreements ------------------------------------------------------------------

export const AGREEMENT_STATUSES = ['active', 'expired'] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

export interface Agreement {
  id: string;
  number: string;
  caseId: string;
  case: { id: string; title: string };
  clientName: string;
  clientDetails: string | null;
  subject: string;
  startDate: string;
  endDate: string | null;
  status: AgreementStatus;
  userId: string;
  orgId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgreementAudit {
  id: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  userId: string;
  timestamp: string;
}

// --- Tasks -------------------------------------------------------------------------

export interface Task {
  id: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  caseId: string | null;
  case: { id: string; title: string } | null;
  userId: string;
  isCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

// --- Messages / Notifications ---------------------------------------------------------

export interface Message {
  id: string;
  fromUserId: string;
  toUserId: string;
  subject: string;
  body: string;
  isRead: boolean;
  isDeletedBySender: boolean;
  isDeletedByReceiver: boolean;
  createdAt: string;
  fromUser: UserProfile | null;
  toUser: UserProfile | null;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string | null;
}

export type NotificationType =
  | 'task_reminder'
  | 'case_status_changed'
  | 'agreement_updated'
  | 'message_received';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

// --- Common -------------------------------------------------------------------------

export interface ApiErrorBody {
  error: string;
}
