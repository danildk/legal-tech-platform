// Единый axios-клиент веб-приложения.
// Фабрика интерцепторов — в @legaltech/shared/api-core (единая с мобилкой).
// withCredentials: true — обязателен для httpOnly cookie refreshToken
// на /api/auth/refresh (gateway/identity ставят cookie c path=/api/auth).

import { createApiClient } from '@legaltech/shared';
import { useAuthStore } from './auth-store';

export const api = createApiClient({
  baseUrl: __API_URL__,
  withCredentials: true,
  getAccessToken: () => useAuthStore.getState().accessToken,
  setAccessToken: (token) => useAuthStore.getState().setToken(token),
  onSessionExpired: () => {
    useAuthStore.getState().clear();
    // Не редиректим при уже открытых публичных экранах.
    if (window.location.pathname !== '/login') {
      window.location.assign('/login');
    }
  },
});
