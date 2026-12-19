// Утилиты JWT: выпуск и верификация access/refresh токенов.
// Access: 15 минут. Refresh: 7 дней.

import jwt, { type SignOptions, type JwtPayload } from 'jsonwebtoken';
import {
  env,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../config/env';

export interface AccessTokenPayload {
  sub: string; // userId
  email: string;
  orgId: string | null;
  role: 'ADMIN' | 'MEMBER' | null;
  typ: 'access';
}

export interface RefreshTokenPayload {
  sub: string; // userId
  jti: string; // уникальный id токена — для инвалидации
  v: number; // tokenVersion на момент выпуска (сверяется с User.tokenVersion)
  typ: 'refresh';
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export function signAccessToken(
  payload: Omit<AccessTokenPayload, 'typ'>,
): string {
  return jwt.sign({ ...payload, typ: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  } satisfies SignOptions);
}

export function signRefreshToken(
  userId: string,
  tokenVersion: number,
): string {
  const payload: RefreshTokenPayload = {
    sub: userId,
    jti: crypto.randomUUID(),
    v: tokenVersion,
    typ: 'refresh',
  };
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: REFRESH_TOKEN_TTL_SECONDS,
  } satisfies SignOptions);
}


export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (typeof decoded === 'string') return null;
    const payload = decoded as JwtPayload & Partial<AccessTokenPayload>;
    if (payload.typ !== 'access' || typeof payload.sub !== 'string') return null;
    return {
      sub: payload.sub,
      email: payload.email ?? '',
      orgId: payload.orgId ?? null,
      role: payload.role ?? null,
      typ: 'access',
    };
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
    if (typeof decoded === 'string') return null;
    const payload = decoded as JwtPayload & Partial<RefreshTokenPayload>;
    if (payload.typ !== 'refresh' || typeof payload.sub !== 'string') return null;
    // Токены без версии (выданные до введения tokenVersion) считаются
    // устаревшими: -1 никогда не совпадёт с User.tokenVersion (>= 0).
    return {
      sub: payload.sub,
      jti: payload.jti ?? '',
      v: typeof payload.v === 'number' ? payload.v : -1,
      typ: 'refresh',
    };
  } catch {
    return null;
  }
}

export function getRefreshTokenExpiry(refreshToken: string): Date {
  const decoded = jwt.decode(refreshToken);
  if (
    decoded !== null &&
    typeof decoded === 'object' &&
    typeof decoded.exp === 'number'
  ) {
    return new Date(decoded.exp * 1000);
  }
  // Fallback: 7 дней от текущего момента
  return new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
}
