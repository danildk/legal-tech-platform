// Хранилище токенов в Android Keystore / iOS Keychain (expo-secure-store).
// httpOnly cookie в RN не работает — refresh-токен храним здесь и шлём
// в теле POST /api/auth/refresh (identity принимает оба варианта).

import * as SecureStore from 'expo-secure-store';

const ACCESS_KEY = 'legaltech.accessToken';
const REFRESH_KEY = 'legaltech.refreshToken';

export async function getAccessToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(ACCESS_KEY);
  } catch {
    return null;
  }
}

export async function setAccessToken(token: string | null): Promise<void> {
  try {
    if (token === null) {
      await SecureStore.deleteItemAsync(ACCESS_KEY);
    } else {
      await SecureStore.setItemAsync(ACCESS_KEY, token);
    }
  } catch {
    // Keystore недоступен — сессия проживёт до закрытия приложения
  }
}

export async function getRefreshToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(REFRESH_KEY);
  } catch {
    return null;
  }
}

export async function setRefreshToken(token: string | null): Promise<void> {
  try {
    if (token === null) {
      await SecureStore.deleteItemAsync(REFRESH_KEY);
    } else {
      await SecureStore.setItemAsync(REFRESH_KEY, token);
    }
  } catch {
    // ignore
  }
}

export async function clearTokens(): Promise<void> {
  await setAccessToken(null);
  await setRefreshToken(null);
}
