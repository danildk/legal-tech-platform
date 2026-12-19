// JWT-auth middleware: те же access-токены, что выпускает identity
// (общий JWT_ACCESS_SECRET). Gateway уже проверяет токен и прокидывает
// x-user-id / x-user-email / x-user-org-id / x-user-role, но сервис
// дублирует проверку — эшелонированная защита (zero trust между сервисами).
// Авторство всегда берём из ПРОВЕРЕННОГО токена (req.user.sub).

import type { Request, Response, NextFunction } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env';
import { unauthorized } from '../utils/http-errors';

export interface TokenPayload {
  sub: string; // userId
  email: string;
  orgId: string | null;
  role: 'ADMIN' | 'MEMBER' | null;
}

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

export function verifyAccess(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (typeof decoded === 'string') return null;
    const payload = decoded as JwtPayload & Partial<TokenPayload>;
    if (typeof payload.sub !== 'string') return null;
    return {
      sub: payload.sub,
      email: payload.email ?? '',
      orgId: payload.orgId ?? null,
      role: payload.role ?? null,
    };
  } catch {
    return null;
  }
}

export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  if (header === undefined || !header.startsWith('Bearer ')) {
    next(unauthorized());
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccess(token);
  if (payload === null) {
    next(unauthorized());
    return;
  }
  req.user = payload;
  next();
}
