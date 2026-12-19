// Env gateway. Прокси-цели настраиваются адресами сервисов
// (в docker-compose — имена контейнеров).

import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

function serviceUrl(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

export interface Env {
  readonly PORT: number;
  readonly NODE_ENV: string;
  readonly JWT_ACCESS_SECRET: string;
  readonly IDENTITY_URL: string;
  readonly ORG_URL: string;
  readonly CASE_URL: string;
  readonly AGREEMENT_URL: string;
  readonly SCHEDULER_URL: string;
  readonly COMM_URL: string;
  readonly RATE_LIMIT_WINDOW_MS: number;
  readonly RATE_LIMIT_MAX: number;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env: Env = {
  PORT: Number.parseInt(process.env.PORT ?? '4000', 10),
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  JWT_ACCESS_SECRET: requireEnv('JWT_ACCESS_SECRET'),
  IDENTITY_URL: serviceUrl('IDENTITY_URL', 'http://localhost:4001'),
  ORG_URL: serviceUrl('ORG_URL', 'http://localhost:4002'),
  CASE_URL: serviceUrl('CASE_URL', 'http://localhost:4003'),
  AGREEMENT_URL: serviceUrl('AGREEMENT_URL', 'http://localhost:4004'),
  SCHEDULER_URL: serviceUrl('SCHEDULER_URL', 'http://localhost:4005'),
  COMM_URL: serviceUrl('COMM_URL', 'http://localhost:4006'),
  RATE_LIMIT_WINDOW_MS: Number.parseInt(
    process.env.RATE_LIMIT_WINDOW_MS ?? '60000',
    10,
  ),
  RATE_LIMIT_MAX: Number.parseInt(process.env.RATE_LIMIT_MAX ?? '300', 10),
};
