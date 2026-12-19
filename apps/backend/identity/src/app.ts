// Identity-сервис: аутентификация, сессии, восстановление пароля.
// Слушает PORT (по умолчанию 4001). Внутренние префиксы: /auth, /users.
// Gateway проксирует /api/auth/* -> сюда (путь передаётся как есть, см. README).

import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { logger } from './utils/logger';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { closeRabbitMQ } from './utils/rabbitmq';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Health-чек для docker-compose (без rate limit)
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'identity' });
  });

  // Общий rate limit; усиленный — на auth-эндпоинтах (защита от брутфорса)
  const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 50,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Слишком много запросов, попробуйте позже' },
  });

  app.use(generalLimiter);

  // Внутренние префиксы. Gateway проксирует /api/auth -> /auth,
  // /api/users -> /users (rewrite выполняет gateway).
  app.use('/auth', authLimiter, authRouter);
  app.use('/users', usersRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function main(): void {
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Identity service listening on :${env.PORT}`, {
      nodeEnv: env.NODE_ENV,
    });
  });

  const shutdown = (signal: string): void => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    server.close(async () => {
      await closeRabbitMQ();
      process.exit(0);
    });
    // Форс-выход, если close завис
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  main();
}
