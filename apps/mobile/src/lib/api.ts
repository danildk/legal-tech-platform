// API-клиент мобилки: фабрика из @legaltech/shared (единая логика
// refresh-интерцептора с вебом). Отличия платформы:
//   - refresh-токен передаётся в ТЕЛЕ /auth/refresh (cookie нет);
//   - baseUrl берётся из app.json -> extra.apiUrl (expo-constants).

import { createApiClient } from '@legaltech/shared';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useAuthStore } from './auth-store';
import { readRefreshToken } from './auth-store';

const apiUrl =
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? 'http://10.0.2.2:4000/api';

export const api = createApiClient({
  baseUrl: apiUrl,
  // RN не поддерживает cookies: refresh идёт с refreshToken в теле.
  withCredentials: false,
  getAccessToken: () => useAuthStore.getState().accessToken,
  setAccessToken: (token) => void useAuthStore.getState().setToken(token),
  getRefreshToken: () => readRefreshToken(),
  onSessionExpired: () => {
    void useAuthStore.getState().clear();
    router.replace('/login');
  },
});
