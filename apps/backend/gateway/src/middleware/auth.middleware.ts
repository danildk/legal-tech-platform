// Централизованная JWT-проверка в gateway.
// Публичные эндпоинты (register/login/forgot/reset) пропускаются без токена;
// все остальные /api/* требуют валидный Bearer access-токен.

import type { Request, Response, NextFunction } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env';

export interface GatewayUser {
  userId: string;
  email: string;
  orgId: string | null;
  role: 'ADMIN' | 'MEMBER' | null;
}

export interface AuthenticatedRequest extends Request {
  gatewayUser?: GatewayUser;
}

const PUBLIC_PATHS: RegExp[] = [
  /^\/api\/auth\/register$/,
  /^\/api\/auth\/login$/,
  /^\/api\/auth\/forgot-password$/,
  /^\/api\/auth\/reset-password$/,
  /^\/api\/auth\/refresh$/,
  /^\/api\/auth\/verify$/,
];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((pattern) => pattern.test(pathname));
}

export function verifyToken(token: string): GatewayUser | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (typeof decoded === 'string') return null;
    const payload = decoded as JwtPayload & Partial<GatewayUser>;
    if (typeof payload.sub !== 'string') return null;
    return {
      userId: payload.sub,
      email: payload.email ?? '',
      orgId: payload.orgId ?? null,
      role: payload.role ?? null,
    };
  } catch {
    return null;
  }
}

export function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  // Middleware смонтирован на /api, поэтому req.path не содержит префикс —
  // используем originalUrl (полный путь + query) и отрезаем query.
  const pathname = req.originalUrl.split('?')[0] ?? req.path;

  // Публичные auth-эндпоинты доступны без токена
  if (isPublicPath(pathname)) {
    next();
    return;
  }

  // Health-эндпоинты сервисов — тоже публичные
  if (req.path === '/health') {
    next();
    return;
  }

  const header = req.headers.authorization;
  if (header === undefined || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Не авторизован' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const user = verifyToken(token);
  if (user === null) {
    res.status(401).json({ error: 'Не авторизован' });
    return;
  }
  req.gatewayUser = user;
  next();
}
