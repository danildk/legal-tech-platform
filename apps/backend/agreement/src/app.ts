// Agreement-сервис: реестр соглашений с RBAC и аудитом изменений.
// Слушает PORT (по умолчанию 4004). Префикс API: /api/agreements
// (gateway проксирует /api/agreements/* БЕЗ rewrite).
//
// Маршруты:
//   POST   /api/agreements            — создать соглашение
//   GET    /api/agreements            — реестр (RBAC: админ — всё org, сотрудник — своё)
//   GET    /api/agreements/:id        — карточка
//   PATCH  /api/agreements/:id        — изменение (+аудит, +событие agreement_updated)
//   DELETE /api/agreements/:id        — удалить (автор/админ)
//   GET    /api/agreements/:id/audit  — история изменений (хронология)

import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { logger } from './utils/logger';
import { agreementsRouter } from './modules/agreements/agreement.routes';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { closeRabbitMQ } from './utils/rabbitmq';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'agreement' });
  });

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });
  app.use(limiter);

  app.use('/api/agreements', agreementsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function main(): void {
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Agreement service listening on :${env.PORT}`, { nodeEnv: env.NODE_ENV });
  });

  const shutdown = (signal: string): void => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    server.close(async () => {
      await closeRabbitMQ();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  main();
}
