// Хуки аутентификации и RBAC для компонентов.

import { useAuthStore } from '@/lib/auth-store';
import type { Agreement, Case, User } from '@legaltech/shared';
import { canEditAgreement, canManageCase } from '@legaltech/shared';

/** Текущий пользователь (в AppLayout гарантированно не null). */
export function useUser(): User | null {
  return useAuthStore((state) => state.user);
}

export function useIsAuthenticated(): boolean {
  return useAuthStore((state) => state.accessToken !== null);
}

/** Управление делом: владелец или ADMIN той же организации. */
export function useCanManageCase(item: Case): boolean {
  const user = useUser();
  if (user === null) return false;
  return canManageCase(user, item);
}

/** Редактирование соглашения: автор или ADMIN той же организации. */
export function useCanEditAgreement(agreement: Agreement): boolean {
  const user = useUser();
  if (user === null) return false;
  return canEditAgreement(user, agreement);
}

export function useIsOrgAdmin(): boolean {
  const user = useUser();
  return user !== null && user.orgId !== null && user.role === 'ADMIN';
}

export function useHasOrganization(): boolean {
  const user = useUser();
  return user !== null && user.orgId !== null;
}
