// Загрузка и валидация переменных окружения identity-сервиса.
// Конфиг strictly-typed: неизвестных/отсутствующих переменных не бывает.

import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export interface Env {
  readonly PORT: number;
  readonly NODE_ENV: string;
  readonly DATABASE_URL: string;
  readonly JWT_ACCESS_SECRET: string;
  readonly JWT_REFRESH_SECRET: string;
  readonly RABBITMQ_URL: string;
  readonly APP_URL: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env: Env = {
  PORT: Number.parseInt(process.env.PORT ?? '4001', 10),
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  DATABASE_URL: requireEnv('DATABASE_URL'),
  JWT_ACCESS_SECRET: requireEnv('JWT_ACCESS_SECRET'),
  JWT_REFRESH_SECRET: requireEnv('JWT_REFRESH_SECRET'),
  RABBITMQ_URL: process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672',
  APP_URL: process.env.APP_URL ?? 'http://localhost:4000',
};

/** Время жизни access-токена: 15 минут (FR: JWT access 15 мин). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
/** Время жизни refresh-токена: 7 дней. */
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
/** Время жизни токена восстановления пароля: 1 час (FR-AUTH-06). */
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
