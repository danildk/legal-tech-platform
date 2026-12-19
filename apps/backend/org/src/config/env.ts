// Env org-сервиса. Сервис верифицирует JWT, выпущенный identity
// (общий секрет через переменные окружения).

import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export interface Env {
  readonly PORT: number;
  readonly NODE_ENV: string;
  readonly DATABASE_URL: string;
  readonly JWT_ACCESS_SECRET: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env: Env = {
  PORT: Number.parseInt(process.env.PORT ?? '4002', 10),
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  DATABASE_URL: requireEnv('DATABASE_URL'),
  JWT_ACCESS_SECRET: requireEnv('JWT_ACCESS_SECRET'),
};
