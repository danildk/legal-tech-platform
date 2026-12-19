// Бизнес-логика cases-модуля: CRUD дел с типизацией и статусами (FR-CASE-01,
// FR-CASE-02), заметки (FR-CASE-03). Права доступа — utils/case-access.ts.
// События RabbitMQ: case_created, case_status_changed (utils/rabbitmq.ts).

import { prisma } from '@legaltech/db';
import type { Case } from '@prisma/client';
import type { Actor } from '../../utils/actor';
import { caseVisibilityFilter, canManageCase, canViewCase } from '../../utils/case-access';
import { caseNotFound, folderNotFound, badRequest, forbidden } from '../../utils/http-errors';
import { publishCaseEvent } from '../../utils/rabbitmq';
import { removeCaseDir } from '../../utils/storage';
import { logger } from '../../utils/logger';
import type { CreateCaseDto, ListCasesQuery, UpdateCaseDto } from './dto/case.dto';

/** Служебное включение: счётчики связанных сущностей для списков/карточки. */
const caseInclude = {
  _count: { select: { documents: true, agreements: true, tasks: true } },
} as const;

export type CaseWithCount = Case & {
  _count: { documents: number; agreements: number; tasks: number };
};

/** Проверяет, что папка принадлежит пользователю (иначе — не найдена). */
async function assertOwnFolder(userId: string, folderId: string): Promise<void> {
  const folder = await prisma.folder.findUnique({ where: { id: folderId } });
  if (folder === null || folder.userId !== userId) {
    throw folderNotFound();
  }
}

export async function createCase(
  actor: Actor,
  dto: CreateCaseDto,
): Promise<CaseWithCount> {
  // FR-CASE-02: корпоративное дело требует контекста организации
  if (dto.type === 'corporate' && actor.orgId === null) {
    throw badRequest('Корпоративное дело можно завести только в контексте организации');
  }
  if (dto.folderId !== undefined && dto.folderId !== null) {
    await assertOwnFolder(actor.userId, dto.folderId);
  }

  const created = await prisma.case.create({
    data: {
      title: dto.title,
      type: dto.type,
      status: dto.status ?? 'new',
      notes: dto.notes ?? null,
      userId: actor.userId,
      // Личные дела не привязываются к организации ни при каких условиях
      orgId: dto.type === 'corporate' ? actor.orgId : null,
      folderId: dto.folderId ?? null,
    },
    include: caseInclude,
  });

  await publishCaseEvent('case_created', {
    id: created.id,
    title: created.title,
    type: created.type,
    userId: created.userId,
    orgId: created.orgId,
    createdAt: created.createdAt.toISOString(),
  });

  return created;
}

export async function listCases(
  actor: Actor,
  query: ListCasesQuery,
): Promise<{ cases: CaseWithCount[]; total: number }> {
  const where = {
    AND: [
      caseVisibilityFilter(actor),
      {
        ...(query.type !== undefined ? { type: query.type } : {}),
        ...(query.status !== undefined ? { status: query.status } : {}),
        ...(query.folderId !== undefined ? { folderId: query.folderId } : {}),
        ...(query.q !== undefined && query.q !== ''
          ? { title: { contains: query.q, mode: 'insensitive' as const } }
          : {}),
      },
    ],
  };

  const [cases, total] = await prisma.$transaction([
    prisma.case.findMany({
      where,
      include: caseInclude,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      skip: query.offset,
    }),
    prisma.case.count({ where }),
  ]);
  return { cases: cases as CaseWithCount[], total };
}

/** Загружает дело с проверкой прав (view). 404 вместо 403 для невидимых. */
export async function getVisibleCase(actor: Actor, id: string): Promise<CaseWithCount> {
  const caseData = await prisma.case.findUnique({
    where: { id },
    include: caseInclude,
  });
  if (caseData === null || !canViewCase(actor, caseData)) {
    throw caseNotFound();
  }
  return caseData as CaseWithCount;
}

/** Загружает дело с правом управления (edit/delete). */
async function getManageableCase(actor: Actor, id: string): Promise<Case> {
  const caseData = await prisma.case.findUnique({ where: { id } });
  if (caseData === null || !canViewCase(actor, caseData)) {
    throw caseNotFound();
  }
  if (!canManageCase(actor, caseData)) {
    throw forbidden('Изменять дело может только владелец или администратор организации');
  }
  return caseData;
}

export async function getCase(actor: Actor, id: string): Promise<CaseWithCount> {
  return getVisibleCase(actor, id);
}

export async function updateCase(
  actor: Actor,
  id: string,
  dto: UpdateCaseDto,
): Promise<CaseWithCount> {
  const current = await getManageableCase(actor, id);
  if (dto.folderId !== undefined && dto.folderId !== null) {
    await assertOwnFolder(actor.userId, dto.folderId);
  }

  const updated = await prisma.case.update({
    where: { id },
    data: {
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      ...(dto.folderId !== undefined ? { folderId: dto.folderId } : {}),
    },
    include: caseInclude,
  });

  if (dto.status !== undefined && dto.status !== current.status) {
    await publishCaseEvent('case_status_changed', {
      id: updated.id,
      title: updated.title,
      type: updated.type,
      userId: updated.userId,
      orgId: updated.orgId,
      oldStatus: current.status,
      newStatus: updated.status,
      changedBy: actor.userId,
      changedAt: updated.updatedAt.toISOString(),
    });
  }
  return updated as CaseWithCount;
}

/** Автосохранение заметок (FR-CASE-03) — lightweight PATCH. */
export async function saveNotes(
  actor: Actor,
  id: string,
  notes: string,
): Promise<CaseWithCount> {
  const current = await getManageableCase(actor, id);
  const updated = await prisma.case.update({
    where: { id: current.id },
    data: { notes },
    include: caseInclude,
  });
  return updated as CaseWithCount;
}

export async function changeStatus(
  actor: Actor,
  id: string,
  status: NonNullable<UpdateCaseDto['status']>,
): Promise<CaseWithCount> {
  return updateCase(actor, id, { status });
}

export async function deleteCase(actor: Actor, id: string): Promise<void> {
  await getManageableCase(actor, id);

  // На соглашения ссылается RESTRICT FK: даём понятную ошибку вместо 500
  const agreementsCount = await prisma.agreement.count({ where: { caseId: id } });
  if (agreementsCount > 0) {
    throw badRequest(
      'Нельзя удалить дело: к нему привязаны соглашения. Сначала удалите или перенесите их.',
    );
  }

  await prisma.case.delete({ where: { id } }); // документы удалятся каскадом в БД

  // БД-каскад не трогает файловую систему — снимаем uploads/{caseId} сами
  await removeCaseDir(id);
  logger.info('Case deleted', { caseId: id, by: actor.userId });
}
