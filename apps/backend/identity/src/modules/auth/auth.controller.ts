// Контроллеры auth-модуля: разбор запроса -> DTO -> service -> HTTP-ответ.
// Контракт ошибок: { "error": "текст" } с соответствующим кодом.

import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import * as authService from './auth.service';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from './dto/auth.dto';
import { HttpError, unauthorized } from '../../utils/http-errors';
import { verifyAccessToken } from '../../utils/jwt';
import { logger } from '../../utils/logger';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header === undefined || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token === '' ? null : token;
}

export const register = wrap(async (req, res) => {
  const dto = registerSchema.parse(req.body);
  const result = await authService.register(dto);
  res.status(201).json(result);
});

export const login = wrap(async (req, res) => {
  const dto = loginSchema.parse(req.body);
  const result = await authService.login(dto, {
    ipAddress:
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ??
      req.ip ??
      null,
    userAgent: req.headers['user-agent'] ?? null,
  });
  // Refresh-токен дублируем в httpOnly cookie (7 дней), как требует ТЗ
  res.cookie('refreshToken', result.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
  res.json({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    user: result.user,
  });
});

export const logout = wrap(async (req, res) => {
  const accessToken = extractBearerToken(req);
  // Refresh может прийти из httpOnly cookie либо в теле (по контракту фронт
  // держит refreshToken в состоянии — принимаем оба варианта).
  const bodyRefresh =
    typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
  const cookieRefresh =
    typeof req.cookies?.refreshToken === 'string'
      ? (req.cookies.refreshToken as string)
      : null;
  const refreshToken = bodyRefresh ?? cookieRefresh;

  await authService.logout({ refreshToken, accessToken });
  res.clearCookie('refreshToken', { path: '/api/auth' });
  res.json({ success: true });
});

export const forgotPassword = wrap(async (req, res) => {
  const dto = forgotPasswordSchema.parse(req.body);
  await authService.forgotPassword(dto);
  // ВСЕГДА успех — не раскрываем существование email
  res.json({ success: true });
});

export const resetPassword = wrap(async (req, res) => {
  const dto = resetPasswordSchema.parse(req.body);
  await authService.resetPassword(dto);
  res.json({ success: true });
});

export const refresh = wrap(async (req, res) => {
  const bodyRefresh =
    typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
  const cookieRefresh =
    typeof req.cookies?.refreshToken === 'string'
      ? (req.cookies.refreshToken as string)
      : null;
  const refreshToken = bodyRefresh ?? cookieRefresh;
  if (refreshToken === null || refreshToken === '') {
    throw unauthorized();
  }
  const result = await authService.refresh(refreshToken);
  res.cookie('refreshToken', result.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
  res.json({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    user: result.user,
  });
});

/** GET /api/auth/me — проверка access-токена (используется фронтендом и e2e). */
export const me = wrap(async (req, res) => {
  const token = extractBearerToken(req);
  if (token === null) throw unauthorized();
  const payload = verifyAccessToken(token);
  if (payload === null) throw unauthorized();
  res.json({
    user: {
      id: payload.sub,
      email: payload.email,
      orgId: payload.orgId,
      role: payload.role,
    },
  });
});

/** Проверка токена из query — используется тестами/документацией. */
export const verify: AsyncHandler = async (req, res, next) => {
  try {
    const token = typeof req.query.token === 'string' ? req.query.token : null;
    if (token === null) throw unauthorized();
    const payload = verifyAccessToken(token);
    if (payload === null) throw unauthorized();
    res.json({ valid: true, userId: payload.sub });
  } catch (err) {
    next(err);
  }
};

export function handleZodError(err: unknown): HttpError | null {
  if (!(err instanceof ZodError)) return null;
  const first = err.issues[0];
  const message = first?.message ?? 'Некорректные данные запроса';
  logger.debug('Validation failed', { issues: err.issues });
  return new HttpError(400, message);
}
