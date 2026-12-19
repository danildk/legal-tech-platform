// Бизнес-логика аутентификации. Все ошибки — через HttpError с сообщениями
// строго по API-контрактам.

import crypto from 'node:crypto';
import { prisma } from '@legaltech/db';
import type { User, PasswordResetToken } from '@legaltech/db';
import {
  hashPassword,
  comparePasswords,
  isPasswordStrong,
} from '../../utils/password';
import {
  emailAlreadyRegistered,
  invalidCredentials,
  invalidOrgKey,
  invalidResetLink,
  passwordSameAsCurrent,
  weakPassword,
} from '../../utils/http-errors';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  getRefreshTokenExpiry,
  type TokenPair,
} from '../../utils/jwt';
import { publishAuthEvent } from '../../utils/rabbitmq';
import { PASSWORD_RESET_TTL_MS, env } from '../../config/env';
import type {
  RegisterDto,
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/auth.dto';

export type MemberRole = 'ADMIN' | 'MEMBER';

export interface AuthUser {
  id: string;
  email: string;
  orgId: string | null;
  role: MemberRole | null;
}

export interface RegisterResult {
  userId: string;
  email: string;
}

export interface LoginResult extends TokenPair {
  user: AuthUser;
}

/** Текущая роль пользователя в его организации (первое членство). */
async function resolveUserRole(
  userId: string,
  orgId: string | null,
): Promise<MemberRole | null> {
  if (orgId === null) return null;
  const membership = await prisma.organizationMember.findFirst({
    where: { userId, orgId },
    select: { role: true },
  });
  return (membership?.role as MemberRole | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// UC-AUTH-01: Вход в систему
// ---------------------------------------------------------------------------

interface LoginContext {
  ipAddress: string | null;
  userAgent: string | null;
}

export async function login(dto: LoginDto, ctx: LoginContext): Promise<LoginResult> {
  // Шаги 1–4: единая ошибка «Неверный Email или пароль» (FR-AUTH-04) —
  // не раскрываем, что именно неверно.
  const user = await prisma.user.findUnique({ where: { email: dto.email } });
  const passwordOk =
    user !== null ? await comparePasswords(dto.password, user.passwordHash) : false;

  if (user === null || !passwordOk) {
    if (user !== null) {
      // Логируем неудачную попытку для существующего пользователя
      await writeLoginLog(user.id, ctx, false);
    }
    throw invalidCredentials();
  }

  let orgId = user.orgId;
  let role: MemberRole | null = null;

  // Шаг 5: корпоративный контекст — валидация API-ключа организации (FR-AUTH-03)
  if (dto.orgKey !== undefined) {
    const organization = await prisma.organization.findUnique({
      where: { apiKey: dto.orgKey },
    });
    const membership =
      organization !== null
        ? await prisma.organizationMember.findFirst({
            where: { userId: user.id, orgId: organization.id },
          })
        : null;

    if (organization === null || membership === null) {
      await writeLoginLog(user.id, ctx, false);
      throw invalidOrgKey(); // 403
    }

    orgId = organization.id;
    role = (membership.role as MemberRole) ?? 'MEMBER';
  } else {
    role = await resolveUserRole(user.id, orgId);
  }

  // Шаги 6–7: токены + LoginLog
  const tokens = await issueTokens(user, orgId, role);
  await writeLoginLog(user.id, ctx, true);

  // Шаг 8: событие user_login
  await publishAuthEvent('user_login', {
    userId: user.id,
    ipAddress: ctx.ipAddress,
    timestamp: new Date().toISOString(),
    success: true,
  });

  // Шаг 9
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: { id: user.id, email: user.email, orgId, role },
  };
}

function issueTokens(
  user: User,
  orgId: string | null,
  role: MemberRole | null,
): TokenPair {
  return {
    accessToken: signAccessToken({
      sub: user.id,
      email: user.email,
      orgId,
      role,
    }),
    // В refresh зашиваем текущую версию токенов пользователя: после сброса
    // пароля (tokenVersion++) все старые refresh отклоняются в refresh().
    refreshToken: signRefreshToken(user.id, user.tokenVersion),
  };
}

async function writeLoginLog(
  userId: string,
  ctx: LoginContext,
  success: boolean,
): Promise<void> {
  try {
    await prisma.loginLog.create({
      data: {
        userId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        success,
      },
    });
  } catch {
    // Лог не должен блокировать вход
  }
}

// ---------------------------------------------------------------------------
// Регистрация
// ---------------------------------------------------------------------------

export async function register(dto: RegisterDto): Promise<RegisterResult> {
  // Шаги 1–2 (валидация email/пароля) выполняются Zod-схемой на уровне DTO;
  // сюда попадают уже отвалидированные данные.
  if (!isPasswordStrong(dto.password)) {
    throw weakPassword();
  }

  // Шаги 3–4: уникальность email
  const existing = await prisma.user.findUnique({
    where: { email: dto.email },
    select: { id: true },
  });
  if (existing !== null) {
    throw emailAlreadyRegistered();
  }

  // Шаги 5–6: hash + создание пользователя
  const passwordHash = await hashPassword(dto.password);
  const user = await prisma.user.create({
    data: {
      email: dto.email,
      passwordHash,
      fullName: dto.fullName ?? null,
    },
  });

  // Шаг 7: событие user_registered
  await publishAuthEvent('user_registered', {
    userId: user.id,
    email: user.email,
  });

  // Шаг 8
  return { userId: user.id, email: user.email };
}

// ---------------------------------------------------------------------------
// UC-AUTH-02: Запрос восстановления пароля
// ---------------------------------------------------------------------------

export async function forgotPassword(dto: ForgotPasswordDto): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email: dto.email } });

  // Если НЕ найден — всё равно успех (безопасность, не раскрываем существование email)
  if (user === null) return;

  // crypto.randomBytes(32).toString('hex'), срок жизни 1 час (FR-AUTH-06)
  const token = crypto.randomBytes(32).toString('hex');
  await prisma.passwordResetToken.create({
    data: {
      token,
      userId: user.id,
      expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
    },
  });

  const resetLink = `${env.APP_URL}/reset-password?token=${token}`;
  await publishAuthEvent('password_reset_requested', {
    userId: user.id,
    email: user.email,
    resetToken: token,
    resetLink,
  });
}

// ---------------------------------------------------------------------------
// UC-AUTH-04: Установка нового пароля
// ---------------------------------------------------------------------------

export async function resetPassword(dto: ResetPasswordDto): Promise<void> {
  // Шаги 1–5: поиск токена, проверка срока и однократности (FR-AUTH-06/09)
  const resetToken = await findValidResetToken(dto.token);
  const user = await prisma.user.findUnique({
    where: { id: resetToken.userId },
  });
  if (user === null) {
    throw invalidResetLink();
  }

  // Шаг 6: сложность уже проверена Zod; дублируем защитную проверку
  if (!isPasswordStrong(dto.newPassword)) {
    throw weakPassword();
  }

  // Шаг 7–8: новый пароль не должен совпадать с текущим (FR-AUTH-10)
  const sameAsCurrent = await comparePasswords(
    dto.newPassword,
    user.passwordHash,
  );
  if (sameAsCurrent) {
    throw passwordSameAsCurrent();
  }

  // Шаги 9–10: обновляем hash, инкрементируем tokenVersion (инвалидация
  // ВСЕХ ранее выданных refresh-токенов пользователя, а не только текущего)
  // и помечаем токен использованным — атомарно.
  const passwordHash = await hashPassword(dto.newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
    }),
    prisma.passwordResetToken.update({
      where: { id: resetToken.id },
      data: { isUsed: true },
    }),
  ]);

  // Чистим истёкшие записи чёрного списка (гигиена таблицы);
  // глобальная инвалидация выполнена через tokenVersion выше.
  await cleanupExpiredBlacklistEntries();

  // Шаг 11: событие password_changed (FR-AUTH-11)
  await publishAuthEvent('password_changed', {
    userId: user.id,
    email: user.email,
    timestamp: new Date().toISOString(),
  });
}

async function findValidResetToken(token: string): Promise<PasswordResetToken> {
  const resetToken = await prisma.passwordResetToken.findUnique({ where: { token } });
  if (
    resetToken === null ||
    resetToken.isUsed ||
    resetToken.expiresAt.getTime() <= Date.now()
  ) {
    throw invalidResetLink();
  }
  return resetToken;
}

// ---------------------------------------------------------------------------
// UC-AUTH-03: Выход из системы
// ---------------------------------------------------------------------------

export interface LogoutInput {
  refreshToken: string | null;
  accessToken: string | null;
}

export async function logout(input: LogoutInput): Promise<void> {
  // Инвалидация refresh-токена: заносим в чёрный список до его срока жизни.
  // Access-токен короткоживущий (15 мин) и истечёт сам; для немедленной
  // инвалидации access заносим и его тоже, если передан.
  const entries: { token: string; expiresAt: Date }[] = [];

  if (input.refreshToken !== null) {
    const payload = verifyRefreshToken(input.refreshToken);
    if (payload !== null) {
      // Учитываем версию: если в refresh зашита устаревшая tokenVersion
      // (пароль уже сброшен), токен мёртв глобально — чернить его в
      // чёрном списке незачем. Реально живые токени заносим как обычно.
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { tokenVersion: true },
      });
      const isLiveToken =
        user !== null && payload.v === user.tokenVersion;
      if (isLiveToken) {
        entries.push({
          token: input.refreshToken,
          expiresAt: getRefreshTokenExpiry(input.refreshToken),
        });
      }
    }
  }
  if (input.accessToken !== null && input.accessToken !== '') {
    entries.push({
      token: input.accessToken,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });
  }

  if (entries.length > 0) {
    await prisma.refreshTokenBlacklist.createMany({
      data: entries,
      skipDuplicates: true,
    });
  }
}

/** Проверка, находится ли refresh-токен в чёрном списке. */
export async function isRefreshTokenBlacklisted(token: string): Promise<boolean> {
  const record = await prisma.refreshTokenBlacklist.findUnique({
    where: { token },
    select: { id: true },
  });
  return record !== null;
}

/** Гигиена: удаление истёкших записей чёрного списка, чтобы таблица не росла.
 * Глобальная инвалидация refresh-токенов при смене пароля выполняется
 * через User.tokenVersion (см. resetPassword и refresh). */
export async function cleanupExpiredBlacklistEntries(): Promise<void> {
  await prisma.refreshTokenBlacklist.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
}

// ---------------------------------------------------------------------------
// Refresh: перевыпуск пары токенов
// ---------------------------------------------------------------------------

export async function refresh(refreshToken: string): Promise<LoginResult> {
  if (await isRefreshTokenBlacklisted(refreshToken)) {
    throw invalidCredentials();
  }

  const payload = verifyRefreshToken(refreshToken);
  if (payload === null) {
    throw invalidCredentials();
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (user === null) {
    throw invalidCredentials();
  }

  // Сверка версии токенов: при смене пароля tokenVersion инкрементируется,
  // поэтому ВСЕ старые refresh-токены (выданные до сброса) здесь
  // отклоняются — 401 «Неверный Email или пароль».
  if (payload.v !== user.tokenVersion) {
    throw invalidCredentials();
  }

  const role = await resolveUserRole(user.id, user.orgId);
  const tokens = issueTokens(user, user.orgId, role);

  // Ротация: старый refresh в чёрный список, выдаём новый
  await prisma.refreshTokenBlacklist.create({
    data: {
      token: refreshToken,
      expiresAt: getRefreshTokenExpiry(refreshToken),
    },
  }).catch(() => {
    // Уже в чёрном списке (повторный запрос) — не критично
  });

  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: {
      id: user.id,
      email: user.email,
      orgId: user.orgId,
      role,
    },
  };
}
