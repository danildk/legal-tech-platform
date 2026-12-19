// «Актёр» запроса: userId из проверенного токена + СВЕЖИЕ orgId/role из БД.
//
// Зачем не из claims токена: access-токен живёт 15 минут, и после join/leave
// (или смены роли) claims в нём устаревают. User.orgId — единственный источник
// истины о текущей организации (HANDOFF §1), роль — из OrganizationMember по
// паре (userId, orgId). Один SELECT с include на запрос — приемлемо для MVP.

import { prisma } from '@legaltech/db';
import { unauthorized } from './http-errors';
import type { TokenPayload } from '../middleware/auth.middleware';

export type OrgRole = 'ADMIN' | 'MEMBER';

export interface Actor {
  /** userId из проверенного access-токена. */
  userId: string;
  email: string;
  /** Текущая организация (null = личный кабинет). */
  orgId: string | null;
  /** Роль в текущей организации (null = вне организации). */
  role: OrgRole | null;
}

export async function loadActor(token: TokenPayload): Promise<Actor> {
  const user = await prisma.user.findUnique({
    where: { id: token.sub },
    include: { memberships: true },
  });
  if (user === null) {
    // Пользователь удалён, но токен ещё жив
    throw unauthorized();
  }
  const orgId = user.orgId;
  const membership =
    orgId === null ? undefined : user.memberships.find((m) => m.orgId === orgId);
  const role: OrgRole | null =
    membership?.role === 'ADMIN' || membership?.role === 'MEMBER' ? membership.role : null;
  return { userId: user.id, email: user.email, orgId, role };
}
