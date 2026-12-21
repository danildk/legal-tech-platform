// Проверка доступа к делу при привязке (caseId в соглашении/задаче).
// Правила видимости — как в case-сервисе (FR-CASE-02): personal — только
// владелец; corporate — владелец + члены организации. Сервисы используют
// ЕДИНУЮ БД (packages/db), поэтому дело читается напрямую через Prisma.

import { prisma } from '@legaltech/db';
import type { Actor } from './actor';
import { caseNotFound } from './http-errors';
import type { Case } from '@prisma/client';

/** Возвращает дело, если оно существует и доступно пользователю для привязки. */
export async function getLinkableCase(actor: Actor, caseId: string): Promise<Case> {
  const caseData = await prisma.case.findUnique({ where: { id: caseId } });
  if (caseData === null) {
    throw caseNotFound();
  }
  const canView =
    caseData.userId === actor.userId ||
    (caseData.type === 'corporate' &&
      caseData.orgId !== null &&
      caseData.orgId === actor.orgId);
  if (!canView) {
    // Не раскрываем существование чужого personal-дела
    throw caseNotFound();
  }
  return caseData;
}
