// Права доступа к делам (FR-CASE-02) — ядро безопасности case-сервиса.
//
// Правила:
//   • personal-дело видит ТОЛЬКО владелец (userId);
//   • corporate-дело видит владелец + все члены организации (orgId);
//   • редактировать/удалять может владелец либо АДМИН той же организации
//     (case.type === 'corporate' && user.orgId === case.orgId && role === 'ADMIN').
// Организация берётся СВЕЖАЯ из БД (utils/actor.ts), а не из claims токена.

import type { Prisma, Case } from '@prisma/client';
import type { Actor } from './actor';

/** Фильтр «дела, видимые пользователю» — для списков и выборок. */
export function caseVisibilityFilter(actor: Actor): Prisma.CaseWhereInput {
  if (actor.orgId === null) {
    // Личный кабинет: только собственные дела
    return { userId: actor.userId };
  }
  // Корпоративный контекст: свои + корпоративные дела своей организации
  return {
    OR: [{ userId: actor.userId }, { type: 'corporate', orgId: actor.orgId }],
  };
}

/** Видимость одного дела (для GET /:id, документов, заметок). */
export function canViewCase(actor: Actor, caseData: Case): boolean {
  if (caseData.userId === actor.userId) return true;
  return (
    caseData.type === 'corporate' &&
    caseData.orgId !== null &&
    caseData.orgId === actor.orgId
  );
}

/** Право на изменение/удаление дела. */
export function canManageCase(actor: Actor, caseData: Case): boolean {
  if (caseData.userId === actor.userId) return true;
  return (
    caseData.type === 'corporate' &&
    caseData.orgId !== null &&
    caseData.orgId === actor.orgId &&
    actor.role === 'ADMIN'
  );
}

/** Человекочитаемые названия статусов (для уведомлений и логов). */
export const CASE_STATUS_LABELS: Record<string, string> = {
  new: 'Новое',
  in_progress: 'В производстве',
  paused: 'Приостановлено',
  completed: 'Завершено',
};
