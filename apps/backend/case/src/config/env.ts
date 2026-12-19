// Загрузка и валидация переменных окружения case-сервиса.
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
  /** Каталог хранения файлов дел (uploads/{caseId}/...). */
  readonly UPLOADS_DIR: string;
  /** Максимальный размер одного файла, МБ. */
  readonly MAX_FILE_SIZE_MB: number;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env: Env = {
  PORT: Number.parseInt(process.env.PORT ?? '4003', 10),
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  DATABASE_URL: requireEnv('DATABASE_URL'),
  JWT_ACCESS_SECRET: requireEnv('JWT_ACCESS_SECRET'),
  RABBITMQ_URL: process.env.RABBITMQ_URL ?? 'amqp://legaltech:legaltech@localhost:5672',
  UPLOADS_DIR: process.env.UPLOADS_DIR ?? 'uploads',
  MAX_FILE_SIZE_MB: Number.parseInt(process.env.MAX_FILE_SIZE_MB ?? '10', 10),
};

/** Лимит одного файла в байтах (multer). */
export const MAX_FILE_SIZE_BYTES = env.MAX_FILE_SIZE_MB * 1024 * 1024;
/** Максимум файлов в одном запросе. */
export const MAX_FILES_PER_REQUEST = 10;
