// Бизнес-логика agreements-модуля: табличный реестр соглашений (FR 4.1),
// RBAC (FR 4.2: админ видит/редактирует всё своей организации, сотрудник —
// только свои записи) и АУДИТ ИЗМЕНЕНИЙ (FR 4.3): при каждом PATCH сравниваются
// старое и новое значения по каждому изменённому полю — по записи на поле.
//
// Событие RabbitMQ: agreement_updated (utils/rabbitmq.ts).

import { prisma } from '@legaltech/db';
import type { Agreement, AgreementAudit } from '@prisma/client';
import type { Actor } from '../../utils/actor';
import { getLinkableCase } from '../../utils/case-access';
import { agreementNotFound, badRequest } from '../../utils/http-errors';
import { publishAgreementEvent } from '../../utils/rabbitmq';
import { logger } from '../../utils/logger';
import type {
  CreateAgreementDto,
  ListAgreementsQuery,
  UpdateAgreementDto,
} from './dto/agreement.dto';

export type AgreementWithCase = Agreement & { case: { id: string; title: string } };

const agreementInclude = {
  case: { select: { id: true, title: true } },
} as const;

/** RBAC-фильтр списка (FR 4.2). */
function agreementVisibilityFilter(actor: Actor) {
  const own = { userId: actor.userId };
  if (actor.orgId !== null && actor.role === 'ADMIN') {
    // Админ: свои записи + все записи своей организации
    return { OR: [own, { orgId: actor.orgId }] };
  }
  // Сотрудник / личный кабинет: только свои записи
  return own;
}

/** Право на просмотр/редактирование записи (FR 4.2). */
function canAccessAgreement(actor: Actor, agreement: Agreement): boolean {
  if (agreement.userId === actor.userId) return true;
  return (
    agreement.orgId !== null &&
    agreement.orgId === actor.orgId &&
    actor.role === 'ADMIN'
  );
}

/** Загружает соглашение с проверкой прав (иначе — не найдено). */
async function getAccessibleAgreement(
  actor: Actor,
  id: string,
): Promise<AgreementWithCase> {
  const agreement = await prisma.agreement.findUnique({
    where: { id },
    include: agreementInclude,
  });
  if (agreement === null || !canAccessAgreement(actor, agreement)) {
    throw agreementNotFound();
  }
  return agreement as AgreementWithCase;
}

export async function createAgreement(
  actor: Actor,
  dto: CreateAgreementDto,
): Promise<AgreementWithCase> {
  // Дело должно существовать и быть доступно пользователю (единая БД)
  await getLinkableCase(actor, dto.caseId);

  const created = await prisma.agreement.create({
    data: {
      number: dto.number,
      caseId: dto.caseId,
      clientName: dto.clientName,
      clientDetails: dto.clientDetails ?? null,
      subject: dto.subject,
      startDate: dto.startDate,
      endDate: dto.endDate ?? null,
      status: dto.status ?? 'active',
      userId: actor.userId,
      orgId: actor.orgId,
    },
    include: agreementInclude,
  });
  logger.info('Agreement created', { agreementId: created.id, by: actor.userId });
  return created as AgreementWithCase;
}

export async function listAgreements(
  actor: Actor,
  query: ListAgreementsQuery,
): Promise<{ agreements: AgreementWithCase[]; total: number }> {
  const where = {
    AND: [
      agreementVisibilityFilter(actor),
      {
        ...(query.status !== undefined ? { status: query.status } : {}),
        ...(query.caseId !== undefined ? { caseId: query.caseId } : {}),
        ...(query.q !== undefined && query.q !== ''
          ? {
              OR: [
                { number: { contains: query.q, mode: 'insensitive' as const } },
                { clientName: { contains: query.q, mode: 'insensitive' as const } },
                { subject: { contains: query.q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      },
    ],
  };

  const [agreements, total] = await prisma.$transaction([
    prisma.agreement.findMany({
      where,
      include: agreementInclude,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      skip: query.offset,
    }),
    prisma.agreement.count({ where }),
  ]);
  return { agreements: agreements as AgreementWithCase[], total };
}

export async function getAgreement(
  actor: Actor,
  id: string,
): Promise<AgreementWithCase> {
  return getAccessibleAgreement(actor, id);
}

/** Приведение значения поля к строке для аудита (null — для пустых). */
function toAuditValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/**
 * Обновление с аудитом (FR 4.3): одна транзакция на update + createMany аудита.
 * По каждой изменённой колонке — отдельная запись AgreementAudit.
 */
export async function updateAgreement(
  actor: Actor,
  id: string,
  dto: UpdateAgreementDto,
): Promise<AgreementWithCase> {
  const current = await getAccessibleAgreement(actor, id);

  // Новое дело (при переносе) должно быть доступно пользователю
  if (dto.caseId !== undefined) {
    await getLinkableCase(actor, dto.caseId);
  }

  // Полная валидация пары дат (старая startDate + новая endDate и наоборот)
  const newStart = dto.startDate ?? current.startDate;
  const newEnd = dto.endDate === undefined ? current.endDate : dto.endDate;
  if (newEnd !== null && newEnd < newStart) {
    throw badRequest('Дата окончания не может быть раньше даты начала');
  }

  // Diff: только реально изменившиеся поля из PATCH-запроса
  const AUDIT_FIELDS = [
    'number',
    'caseId',
    'clientName',
    'clientDetails',
    'subject',
    'startDate',
    'endDate',
    'status',
  ] as const;
  const audits: {
    agreementId: string;
    field: string;
    oldValue: string | null;
    newValue: string | null;
    userId: string;
  }[] = [];

  for (const field of AUDIT_FIELDS) {
    if (dto[field] === undefined) continue;
    const oldValue = toAuditValue(current[field]);
    const newValue = toAuditValue(dto[field]);
    if (oldValue === newValue) continue; // значение не изменилось — не шумим
    audits.push({ agreementId: id, field, oldValue, newValue, userId: actor.userId });
  }

  const [updated] = await prisma.$transaction([
    prisma.agreement.update({
      where: { id },
      data: {
        ...(dto.number !== undefined ? { number: dto.number } : {}),
        ...(dto.caseId !== undefined ? { caseId: dto.caseId } : {}),
        ...(dto.clientName !== undefined ? { clientName: dto.clientName } : {}),
        ...(dto.clientDetails !== undefined ? { clientDetails: dto.clientDetails } : {}),
        ...(dto.subject !== undefined ? { subject: dto.subject } : {}),
        ...(dto.startDate !== undefined ? { startDate: dto.startDate } : {}),
        ...(dto.endDate !== undefined ? { endDate: dto.endDate } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
      include: agreementInclude,
    }),
    ...(audits.length > 0
      ? [prisma.agreementAudit.createMany({ data: audits })]
      : []),
  ]);

  if (audits.length > 0) {
    await publishAgreementEvent('agreement_updated', {
      id,
      number: updated.number,
      userId: updated.userId,
      orgId: updated.orgId,
      changedFields: audits.map((a) => a.field),
      changedBy: actor.userId,
      changedAt: updated.updatedAt.toISOString(),
    });
    logger.info('Agreement updated', { agreementId: id, changed: audits.map((a) => a.field) });
  }
  return updated as AgreementWithCase;
}

export async function deleteAgreement(actor: Actor, id: string): Promise<void> {
  await getAccessibleAgreement(actor, id);
  await prisma.agreement.delete({ where: { id } }); // аудит удаляется каскадом
  logger.info('Agreement deleted', { agreementId: id, by: actor.userId });
}

/** История изменений соглашения (FR 4.3), хронологически. */
export async function listAudit(
  actor: Actor,
  id: string,
): Promise<AgreementAudit[]> {
  await getAccessibleAgreement(actor, id);
  return prisma.agreementAudit.findMany({
    where: { agreementId: id },
    orderBy: { timestamp: 'asc' },
  });
}
