// API-функции мобилки: подмножество контрактов, нужное мобильному UI.
// Форматы ответов идентичны вебу — см. apps/web/src/lib/api-clients.ts.

import { api } from './api';
import { getRefreshToken } from './secure-tokens';
import type { Case, LoginResponse, MeResponse, Task, User } from '@legaltech/shared';

// --- Auth -----------------------------------------------------------------------

export async function loginUser(payload: {
  email: string;
  password: string;
  orgKey?: string;
}): Promise<LoginResponse> {
  const { data } = await api.post<LoginResponse>('/auth/login', payload);
  return data;
}

export async function fetchMe(): Promise<User> {
  const { data } = await api.get<MeResponse>('/users/me');
  return data.user;
}

export async function logoutUser(): Promise<void> {
  const refreshToken = await getRefreshToken();
  await api.post('/auth/logout', { refreshToken });
}

// --- Cases ------------------------------------------------------------------------

export async function fetchCases(params: { limit?: number; status?: string } = {}): Promise<Case[]> {
  const { data } = await api.get<{ cases: Case[]; total: number }>('/cases', { params });
  return data.cases;
}

export async function fetchCase(id: string): Promise<Case> {
  const { data } = await api.get<{ case: Case }>(`/cases/${id}`);
  return data.case;
}

export async function changeCaseStatus(id: string, status: string): Promise<Case> {
  const { data } = await api.patch<{ case: Case }>(`/cases/${id}/status`, { status });
  return data.case;
}

export async function saveCaseNotes(id: string, notes: string): Promise<Case> {
  const { data } = await api.patch<{ case: Case }>(`/cases/${id}/notes`, { notes });
  return data.case;
}

// --- Tasks -------------------------------------------------------------------------

export async function fetchTasks(params: { status?: 'active' | 'completed' } = {}): Promise<Task[]> {
  const { data } = await api.get<{ tasks: Task[]; total: number }>('/tasks', { params });
  return data.tasks;
}

export async function toggleTask(id: string, isCompleted: boolean): Promise<Task> {
  const { data } = await api.patch<{ task: Task }>(`/tasks/${id}`, { isCompleted });
  return data.task;
}

// --- Org ------------------------------------------------------------------------------

export async function joinOrganization(apiKey: string): Promise<void> {
  await api.post('/org/organizations/join', { apiKey });
}
