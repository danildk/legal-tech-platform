// Бизнес-логика организаций. Один Prisma-клиент с моделями User,
// Organization, OrganizationMember из общего пакета @legaltech/db.

import crypto from 'node:crypto';
import { prisma } from '@legaltech/db';
import type { Organization } from '@legaltech/db';
import {
  alreadyMember,
  adminOnly,
  notAMember,
  organizationByIdNotFound,
  organizationNotFound,
} from '../../utils/http-errors';
import type { CreateOrganizationDto, JoinOrganizationDto } from './dto/organization.dto';

export type MemberRole = 'ADMIN' | 'MEMBER';

export interface CreateOrganizationResult {
  id: string;
  name: string;
  apiKey: string;
}

export interface JoinOrganizationResult {
  orgId: string;
  role: MemberRole;
}

export interface MemberDto {
  userId: string;
  email: string;
  fullName: string | null;
  role: string;
}

/**
 * Генерация уникального 6-значного API-ключа:
 * crypto.randomBytes(3).toString('hex').toUpperCase() -> 6 hex-символов.
 * При коллизии перегенерируем (максимум 5 попыток).
 */
export async function generateUniqueApiKey(): Promise<string> {
  const MAX_ATTEMPTS = 5;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const apiKey = crypto.randomBytes(3).toString('hex').toUpperCase();
    const existing = await prisma.organization.findUnique({
      where: { apiKey },
      select: { id: true },
    });
    if (existing === null) return apiKey;
  }
  // Практически недостижимо (16^6 = 16.7 млн комбинаций)
  throw new Error('Не удалось сгенерировать уникальный API-ключ');
}

// ---------------------------------------------------------------------------
// Создание организации
// ---------------------------------------------------------------------------

export async function createOrganization(
  userId: string,
  dto: CreateOrganizationDto,
): Promise<CreateOrganizationResult> {
  const apiKey = await generateUniqueApiKey();

  // Организация + членство ADMIN + обновление User.orgId — атомарно
  const organization = await prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: { name: dto.name, apiKey },
    });
    await tx.organizationMember.create({
      data: { userId, orgId: org.id, role: 'ADMIN' },
    });
    await tx.user.update({
      where: { id: userId },
      data: { orgId: org.id },
    });
    return org;
  });

  return { id: organization.id, name: organization.name, apiKey: organization.apiKey };
}

// ---------------------------------------------------------------------------
// Присоединение по ключу
// ---------------------------------------------------------------------------

export async function joinOrganization(
  userId: string,
  dto: JoinOrganizationDto,
): Promise<JoinOrganizationResult> {
  // Шаг 2: поиск организации по apiKey
  const organization = await prisma.organization.findUnique({
    where: { apiKey: dto.apiKey },
  });
  if (organization === null) {
    throw organizationNotFound(); // 404
  }

  // Шаг 3–4: пользователь не должен уже состоять в этой организации
  const existingMembership = await prisma.organizationMember.findFirst({
    where: { userId, orgId: organization.id },
  });
  if (existingMembership !== null) {
    throw alreadyMember(); // 400
  }

  // Шаги 5–6: членство MEMBER + обновление User.orgId
  await prisma.$transaction([
    prisma.organizationMember.create({
      data: { userId, orgId: organization.id, role: 'MEMBER' },
    }),
    prisma.user.update({
      where: { id: userId },
      data: { orgId: organization.id },
    }),
  ]);

  return { orgId: organization.id, role: 'MEMBER' };
}

// ---------------------------------------------------------------------------
// Отвязка от организации
// ---------------------------------------------------------------------------

export async function leaveOrganization(userId: string): Promise<void> {
  // Шаги 1–3
  const membership = await prisma.organizationMember.findFirst({
    where: { userId },
  });
  if (membership === null) {
    throw notAMember(); // 400
  }

  // Шаг 4: удалить членство, сбросить User.orgId
  await prisma.$transaction([
    prisma.organizationMember.delete({ where: { id: membership.id } }),
    prisma.user.update({
      where: { id: userId },
      data: { orgId: null },
    }),
  ]);
}

// ---------------------------------------------------------------------------
// Список участников
// ---------------------------------------------------------------------------

export async function listMembers(
  requesterId: string,
  organizationId: string,
): Promise<MemberDto[]> {
  // Шаг 1: запрашивающий должен быть ADMIN этой организации
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
  });
  if (organization === null) {
    throw organizationByIdNotFound();
  }

  const requesterMembership = await prisma.organizationMember.findFirst({
    where: { userId: requesterId, orgId: organizationId },
  });
  if (requesterMembership === null || requesterMembership.role !== 'ADMIN') {
    throw adminOnly(); // 403
  }

  // Шаг 3: список участников с данными пользователей
  const memberships = await prisma.organizationMember.findMany({
    where: { orgId: organizationId },
    include: { user: { select: { id: true, email: true, fullName: true } } },
  });

  return memberships.map((membership) => ({
    userId: membership.user.id,
    email: membership.user.email,
    fullName: membership.user.fullName,
    role: membership.role,
  }));
}

/** Текущая организация пользователя (для /organizations/me). */
export async function getMyOrganization(
  userId: string,
): Promise<Organization & { role: MemberRole } | null> {
  const membership = await prisma.organizationMember.findFirst({
    where: { userId },
    include: { org: true },
  });
  if (membership === null) return null;
  return { ...membership.org, role: membership.role as MemberRole };
}
