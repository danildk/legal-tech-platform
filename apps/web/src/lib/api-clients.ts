// API-функции по контрактам бэкенда (проверены по контроллерам сервисов).
// Каждая функция типизирована ответом из @legaltech/shared.

import { api } from './api';
import type {
  Agreement,
  AgreementAudit,
  Case,
  CaseStatus,
  CaseType,
  Document,
  Folder,
  LoginResponse,
  MeResponse,
  Message,
  Notification,
  Organization,
  OrgMember,
  RefreshResponse,
  RegisterResponse,
  Task,
} from '@legaltech/shared';

// --- Auth ---------------------------------------------------------------------

export async function registerUser(payload: {
  email: string;
  password: string;
  fullName?: string;
}): Promise<RegisterResponse> {
  const { data } = await api.post<RegisterResponse>('/auth/register', payload);
  return data;
}

export async function loginUser(payload: {
  email: string;
  password: string;
  orgKey?: string;
}): Promise<LoginResponse> {
  const { data } = await api.post<LoginResponse>('/auth/login', payload);
  return data;
}

export async function logoutUser(): Promise<void> {
  // Даже при сетевом сбое локальный стейт чистится вызывающей стороной (UC-AUTH-03, поток 5a).
  await api.post('/auth/logout', {});
}

export async function fetchMe(): Promise<MeResponse> {
  const { data } = await api.get<MeResponse>('/users/me');
  return data;
}

export async function forgotPassword(email: string): Promise<void> {
  await api.post('/auth/forgot-password', { email });
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await api.post('/auth/reset-password', { token, newPassword });
}

export async function verifyResetToken(token: string): Promise<{ valid: boolean }> {
  const { data } = await api.get<{ valid: boolean }>('/auth/verify', {
    params: { token },
  });
  return data;
}

/** Обновление accessToken после refresh-интерцептора (user приходит в ответе). */
export async function refreshSession(): Promise<RefreshResponse> {
  const { data } = await api.post<RefreshResponse>('/auth/refresh', {});
  return data;
}

// --- Organization ------------------------------------------------------------------

export async function createOrganization(name: string): Promise<Organization> {
  const { data } = await api.post<{ id: string; name: string; apiKey: string }>(
    '/org/organizations',
    { name },
  );
  return { ...data, role: 'ADMIN' };
}

export async function joinOrganization(apiKey: string): Promise<{ orgId: string; role: 'MEMBER' }> {
  const { data } = await api.post<{ orgId: string; role: 'MEMBER' }>(
    '/org/organizations/join',
    { apiKey },
  );
  return data;
}

export async function leaveOrganization(): Promise<void> {
  await api.post('/org/organizations/leave', {});
}

export async function fetchMyOrganization(): Promise<Organization | null> {
  const { data } = await api.get<{ organization: Organization | null }>(
    '/org/organizations/me',
  );
  return data.organization;
}

export async function fetchOrgMembers(orgId: string): Promise<OrgMember[]> {
  const { data } = await api.get<{ members: OrgMember[] }>(
    `/org/organizations/${orgId}/members`,
  );
  return data.members;
}

// --- Cases ---------------------------------------------------------------------------

export interface CaseFilters {
  type?: CaseType;
  status?: CaseStatus;
  folderId?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export async function fetchCases(filters: CaseFilters = {}): Promise<{ cases: Case[]; total: number }> {
  const { data } = await api.get<{ cases: Case[]; total: number }>('/cases', {
    params: filters,
  });
  return data;
}

export async function fetchCase(id: string): Promise<Case> {
  const { data } = await api.get<{ case: Case }>(`/cases/${id}`);
  return data.case;
}

export async function createCase(payload: {
  title: string;
  type: CaseType;
  folderId?: string | null;
}): Promise<Case> {
  const { data } = await api.post<{ case: Case }>('/cases', payload);
  return data.case;
}

export async function updateCase(
  id: string,
  payload: { title?: string; status?: CaseStatus; folderId?: string | null },
): Promise<Case> {
  const { data } = await api.patch<{ case: Case }>(`/cases/${id}`, payload);
  return data.case;
}

/** Автосохранение заметок (FR-CASE-03) — вызывается debounce-хуком. */
export async function saveCaseNotes(id: string, notes: string): Promise<Case> {
  const { data } = await api.patch<{ case: Case }>(`/cases/${id}/notes`, { notes });
  return data.case;
}

export async function changeCaseStatus(id: string, status: CaseStatus): Promise<Case> {
  const { data } = await api.patch<{ case: Case }>(`/cases/${id}/status`, { status });
  return data.case;
}

export async function deleteCase(id: string): Promise<void> {
  await api.delete(`/cases/${id}`);
}

export async function fetchFolders(): Promise<Folder[]> {
  const { data } = await api.get<{ folders: Folder[] }>('/cases/folders');
  return data.folders;
}

// --- Documents --------------------------------------------------------------------------

export async function uploadDocuments(
  caseId: string,
  files: File[],
): Promise<Document[]> {
  const form = new FormData();
  for (const file of files) {
    form.append('file', file);
  }
  const { data } = await api.post<{ documents: Document[] }>(
    `/cases/${caseId}/documents`,
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return data.documents;
}

export async function fetchDocuments(caseId: string): Promise<Document[]> {
  const { data } = await api.get<{ documents: Document[] }>(`/cases/${caseId}/documents`);
  return data.documents;
}

export async function deleteDocument(caseId: string, documentId: string): Promise<void> {
  await api.delete(`/cases/${caseId}/documents/${documentId}`);
}

// --- Agreements ---------------------------------------------------------------------------

export interface AgreementFilters {
  status?: 'active' | 'expired';
  caseId?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export async function fetchAgreements(
  filters: AgreementFilters = {},
): Promise<{ agreements: Agreement[]; total: number }> {
  const { data } = await api.get<{ agreements: Agreement[]; total: number }>(
    '/agreements',
    { params: filters },
  );
  return data;
}

export async function createAgreement(payload: {
  number: string;
  caseId: string;
  clientName: string;
  clientDetails?: string;
  subject: string;
  startDate: string;
  endDate?: string | null;
}): Promise<Agreement> {
  const { data } = await api.post<{ agreement: Agreement }>('/agreements', payload);
  return data.agreement;
}

export async function updateAgreement(
  id: string,
  payload: Partial<{
    number: string;
    caseId: string;
    clientName: string;
    clientDetails: string | null;
    subject: string;
    startDate: string;
    endDate: string | null;
    status: 'active' | 'expired';
  }>,
): Promise<Agreement> {
  const { data } = await api.patch<{ agreement: Agreement }>(`/agreements/${id}`, payload);
  return data.agreement;
}

export async function deleteAgreement(id: string): Promise<void> {
  await api.delete(`/agreements/${id}`);
}

export async function fetchAgreementAudit(id: string): Promise<AgreementAudit[]> {
  const { data } = await api.get<{ audits: AgreementAudit[] }>(`/agreements/${id}/audit`);
  return data.audits;
}

// --- Tasks ---------------------------------------------------------------------------------

export interface TaskFilters {
  status?: 'active' | 'completed';
  caseId?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export async function fetchTasks(filters: TaskFilters = {}): Promise<{ tasks: Task[]; total: number }> {
  const { data } = await api.get<{ tasks: Task[]; total: number }>('/tasks', {
    params: filters,
  });
  return data;
}

export async function createTask(payload: {
  title: string;
  description?: string | null;
  dueDate?: string | null;
  caseId?: string | null;
}): Promise<Task> {
  const { data } = await api.post<{ task: Task }>('/tasks', payload);
  return data.task;
}

export async function updateTask(
  id: string,
  payload: Partial<{
    title: string;
    description: string | null;
    dueDate: string | null;
    caseId: string | null;
    isCompleted: boolean;
  }>,
): Promise<Task> {
  const { data } = await api.patch<{ task: Task }>(`/tasks/${id}`, payload);
  return data.task;
}

export async function deleteTask(id: string): Promise<void> {
  await api.delete(`/tasks/${id}`);
}

// --- Messages / Notifications ----------------------------------------------------------------

export async function fetchMessages(
  folder: 'inbox' | 'sent',
): Promise<{ messages: Message[]; total: number }> {
  const { data } = await api.get<{ messages: Message[]; total: number }>('/messages', {
    params: { folder },
  });
  return data;
}

export async function fetchMessage(id: string): Promise<Message> {
  const { data } = await api.get<{ message: Message }>(`/messages/${id}`);
  return data.message;
}

export async function sendMessage(payload: {
  toUserId: string;
  subject?: string;
  body: string;
}): Promise<Message> {
  const { data } = await api.post<{ message: Message }>('/messages', payload);
  return data.message;
}

export async function markMessageRead(id: string): Promise<void> {
  await api.patch(`/messages/${id}/read`, { isRead: true });
}

export async function deleteMessage(id: string): Promise<void> {
  await api.delete(`/messages/${id}`);
}

export async function fetchUnreadCount(): Promise<number> {
  const { data } = await api.get<{ unreadCount: number }>('/messages/unread-count');
  return data.unreadCount;
}

export async function fetchNotifications(
  unreadOnly = false,
): Promise<{ notifications: Notification[]; total: number }> {
  const { data } = await api.get<{ notifications: Notification[]; total: number }>(
    '/messages/notifications',
    { params: { unreadOnly: unreadOnly ? 'true' : undefined } },
  );
  return data;
}

export async function markAllNotificationsRead(): Promise<number> {
  const { data } = await api.patch<{ success: boolean; updated: number }>(
    '/messages/notifications/read-all',
    {},
  );
  return data.updated;
}

export async function markNotificationRead(id: string): Promise<void> {
  await api.patch(`/messages/notifications/${id}/read`, {});
}
