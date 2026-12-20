// Глобальный стейт аутентификации (Zustand).
// accessToken хранится в localStorage (переживает перезагрузку),
// пользователь — в сторе. Refresh-токен НЕ хранится в JS: бэкенд отдаёт
// его в httpOnly cookie (path=/api/auth), браузер отправляет сам.

import { create } from 'zustand';
import type { User } from '@legaltech/shared';

const STORAGE_KEY = 'legaltech.accessToken';

function readToken(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

interface AuthState {
  accessToken: string | null;
  user: User | null;
  /** Гидрация после перезагрузки страницы. */
  hydrated: boolean;
  setSession: (token: string, user: User) => void;
  setUser: (user: User) => void;
  setToken: (token: string | null) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: readToken(),
  user: null,
  hydrated: false,
  setSession: (token, user) => {
    try {
      localStorage.setItem(STORAGE_KEY, token);
    } catch {
      // localStorage недоступен (приватный режим) — токен живёт до перезагрузки
    }
    set({ accessToken: token, user, hydrated: true });
  },
  setUser: (user) => set({ user }),
  setToken: (token) => {
    if (token === null) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, token);
      } catch {
        // ignore
      }
    }
    set({ accessToken: token });
  },
  clear: () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    set({ accessToken: null, user: null, hydrated: true });
  },
}));
