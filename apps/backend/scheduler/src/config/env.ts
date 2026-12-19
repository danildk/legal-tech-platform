// Загрузка и валидация переменных окружения scheduler-сервиса.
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
  readonly RABBITMQ_URL: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env: Env = {
  PORT: Number.parseInt(process.env.PORT ?? '4005', 10),
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  DATABASE_URL: requireEnv('DATABASE_URL'),
  JWT_ACCESS_SECRET: requireEnv('JWT_ACCESS_SECRET'),
  RABBITMQ_URL: process.env.RABBITMQ_URL ?? 'amqp://legaltech:legaltech@localhost:5672',
};

/** Период запуска cron-воркера напоминаний: раз в минуту (FR 3.3). */
export const REMINDER_INTERVAL_MS = 60 * 1000;
/** Горизонт напоминаний: задачи с dueDate в ближайший час (FR 3.3). */
export const REMINDER_WINDOW_MS = 60 * 60 * 1000;
