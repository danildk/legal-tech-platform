// Русские подписи для enum-значений API и хелперы форматирования.
// Единый источник отображения — веб и мобилка используют одни лейблы.

import type { CaseStatus, CaseType, AgreementStatus, MemberRole } from './types';

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  new: 'Подготовка',
  in_progress: 'В производстве',
  paused: 'Приостановлено',
  completed: 'Завершено',
};

export const CASE_TYPE_LABELS: Record<CaseType, string> = {
  personal: 'Личное',
  corporate: 'Корпоративное',
};

export const AGREEMENT_STATUS_LABELS: Record<AgreementStatus, string> = {
  active: 'Действует',
  expired: 'Завершено',
};

export const ROLE_LABELS: Record<MemberRole, string> = {
  ADMIN: 'Администратор',
  MEMBER: 'Участник',
};

export const AGREEMENT_FIELD_LABELS: Record<string, string> = {
  number: 'Номер',
  clientName: 'Доверитель',
  clientDetails: 'Реквизиты доверителя',
  subject: 'Предмет поручения',
  startDate: 'Дата начала',
  endDate: 'Дата окончания',
  status: 'Статус',
};

/** «12 марта 2026» — для карточек и таблиц. */
export function formatDate(iso: string | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** «12 марта» — для компактных списков и календаря. */
export function formatShortDate(iso: string | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

/** «19.12.2026, 14:05» — для аудита, сообщений, логов. */
export function formatDateTime(iso: string | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Ключ дня YYYY-MM-DD в локальном времени (для календаря). */
export function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** «1,2 МБ» — размер файлов. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

/** Дата для <input type="date">: YYYY-MM-DD. */
export function toDateInputValue(iso: string | null | undefined): string {
  if (iso === null || iso === undefined || iso === '') return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return dateKey(date);
}
