// JWT-auth middleware: проверка Bearer-токена и извлечение userId.
// Используется защищёнными эндпоинтами (users/me и т.п.).

import type { Request, Response, NextFunction } from 'express';
import { unauthorized } from '../utils/http-errors';
import { verifyAccessToken, type AccessTokenPayload } from '../utils/jwt';

export interface AuthenticatedRequest extends Request {
  user?: AccessTokenPayload;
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
  const payload = verifyAccessToken(token);
  if (payload === null) {
    next(unauthorized());
    return;
  }
  req.user = payload;
  next();
}
