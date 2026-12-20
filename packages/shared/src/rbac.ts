// RBAC-правила платформы, зеркалящие сервисы бэкенда:
//  - personal-дела видит только владелец (userId);
//  - corporate-дела видит вся организация (orgId), редактируют владелец
//    и ADMIN той же организации (case.service.ts -> assertCanManage);
//  - соглашения: MEMBER видит/редактирует только свои, ADMIN — все org
//    (agreement.service.ts -> agreementVisibilityFilter).
// Чистые функции без зависимостей — шарятся вебом и мобилкой.

import type { Agreement, Case, User } from './types';

/** Может ли пользователь редактировать/удалять дело. */
export function canManageCase(user: Pick<User, 'id' | 'orgId' | 'role'>, item: Case): boolean {
  if (item.userId === user.id) return true;
  return (
    item.type === 'corporate' &&
    item.orgId !== null &&
    item.orgId === user.orgId &&
    user.role === 'ADMIN'
  );
}

/** Может ли пользователь редактировать/удалять запись соглашения. */
export function canEditAgreement(
  user: Pick<User, 'id' | 'orgId' | 'role'>,
  agreement: Agreement,
): boolean {
  if (agreement.userId === user.id) return true;
  return user.role === 'ADMIN' && agreement.orgId !== null && agreement.orgId === user.orgId;
}

/** Виден ли элемент управления «Организация» (создать/вступить). */
export function canJoinOrganization(user: Pick<User, 'orgId'>): boolean {
  return user.orgId === null;
}

/** Настройки организации и список участников — только ADMIN (org-сервис, 403). */
export function canViewOrgSettings(user: Pick<User, 'orgId' | 'role'>): boolean {
  return user.orgId !== null && user.role === 'ADMIN';
}

/** Внутренняя почта доступна только в контексте организации (comm, FR 6.1). */
export function canUseMailbox(user: Pick<User, 'orgId'>): boolean {
  return user.orgId !== null;
}
