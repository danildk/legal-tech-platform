// Auth-store мобилки: access-токен в памяти + secure-store,
// refresh-токен ТОЛЬКО в secure-store (в JS-стейт не попадает).

import { create } from 'zustand';
import type { User } from '@legaltech/shared';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setAccessToken,
  setRefreshToken,
} from './secure-tokens';

interface AuthState {
  accessToken: string | null;
  user: User | null;
  /** Гидрация из secure-store при старте приложения. */
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setSession: (accessToken: string, refreshToken: string, user: User) => Promise<void>;
  setUser: (user: User) => void;
  setToken: (token: string | null) => Promise<void>;
  clear: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  hydrated: false,

  hydrate: async () => {
    const token = await getAccessToken();
    set({ accessToken: token, hydrated: true });
  },

  setSession: async (accessToken, refreshToken, user) => {
    await setAccessToken(accessToken);
    await setRefreshToken(refreshToken);
    set({ accessToken, user });
  },

  setUser: (user) => set({ user }),

  setToken: async (token) => {
    await setAccessToken(token);
    set({ accessToken: token });
  },

  clear: async () => {
    await clearTokens();
    set({ accessToken: null, user: null, hydrated: true });
  },
}));

/** Refresh-токен для тела запроса (api-core). */
export async function readRefreshToken(): Promise<string | null> {
  return getRefreshToken();
}
