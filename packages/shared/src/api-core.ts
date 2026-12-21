// Фабрика API-клиента, общая для веба и React Native.
//
// Контракт бэкенда (проверен по исходникам gateway/identity):
//   - все запросы через gateway: {BASE_URL}/api/*
//   - доступ: Authorization: Bearer <accessToken> (15 минут)
//   - refresh: POST /api/auth/refresh c credentials (httpOnly cookie
//     refreshToken с path=/api/auth) или refreshToken в теле (мобилка)
//   - ошибки: { error: "текст" }, коды 400/401/403/404/500
//
// Платформа передаёт адаптеры: хранение accessToken, получение
// refreshToken для тела, колбэк «сессия истекла», withCredentials.

import axios, {
  type AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';
import { z } from 'zod';
import type { RefreshResponse } from './types';

export interface ApiClientOptions {
  /** Полный базовый URL до /api включительно, например http://localhost:4000/api. */
  baseUrl: string;
  /** Прислать ли httpOnly cookie (браузер). RN использует токен из тела. */
  withCredentials?: boolean;
  /** Текущий access-токен (null — гость). Может быть async (RN: secure-store). */
  getAccessToken: () => string | null | Promise<string | null>;
  /** Обновляет access-токен в сторе после refresh. */
  setAccessToken: (token: string | null) => void;
  /** Refresh-токен из безопасного хранилища (RN). Браузер отдаёт undefined. */
  getRefreshToken?: () => string | null | Promise<string | null>;
  /** Сессия безвозвратно истекла: refresh не удался. */
  onSessionExpired: () => void;
}

interface RetriableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
  _skipAuthRefresh?: boolean;
}

/** Достаёт человекочитаемый текст ошибки из { error } либо сообщение axios. */
export function extractApiError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: unknown } | undefined;
    if (typeof data?.error === 'string' && data.error !== '') return data.error;
    if (error.code === 'ERR_NETWORK') return 'Сервер недоступен. Проверьте подключение.';
    return error.message;
  }
  return 'Неизвестная ошибка';
}

/** Первое сообщение ZodError для тостов форм. */
export function firstZodMessage(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues[0]?.message ?? 'Проверьте правильность заполнения полей';
  }
  return extractApiError(error);
}

/**
 * Создаёт axios-инстанс с интерцепторами:
 * 1) подстановка Bearer; 2) единственный refresh при 401 и повтор запроса.
 */
export function createApiClient(options: ApiClientOptions): AxiosInstance {
  const client = axios.create({
    baseURL: options.baseUrl,
    withCredentials: options.withCredentials ?? false,
    headers: { 'Content-Type': 'application/json' },
  });

  client.interceptors.request.use(async (config) => {
    const token = await options.getAccessToken();
    if (token !== null && token !== undefined) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  let refreshInFlight: Promise<string | null> | null = null;

  async function refreshAccessToken(): Promise<string | null> {
    const stored =
      options.getRefreshToken !== undefined ? await options.getRefreshToken() : undefined;
    const body = stored !== null && stored !== undefined ? { refreshToken: stored } : {};
    // Отдельный axios-вызов: без интерцепторов и Bearer, credentials по флагу.
    const { data } = await axios.post<RefreshResponse>(
      `${options.baseUrl}/auth/refresh`,
      body,
      { withCredentials: options.withCredentials ?? false },
    );
    const token = data.accessToken ?? null;
    options.setAccessToken(token);
    return token;
  }

  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const config = error.config as RetriableConfig | undefined;
      const status = error.response?.status;

      // 401 от refresh-запроса не ретраим: выход.
      const isRefreshCall = config?.url?.includes('/auth/refresh') ?? false;

      if (status === 401 && config !== undefined && !config._retry && !isRefreshCall) {
        config._retry = true;
        try {
          refreshInFlight ??= refreshAccessToken().finally(() => {
            refreshInFlight = null;
          });
          const token = await refreshInFlight;
          if (token !== null) {
            config.headers.Authorization = `Bearer ${token}`;
            return client.request(config);
          }
        } catch {
          // refresh не удался — ниже уводим на логин
        }
        options.onSessionExpired();
      }
      return Promise.reject(error);
    },
  );

  return client;
}
