// API Gateway: единая точка входа (порт 4000).
// Порядок middleware: security -> logging -> rate limit -> auth -> proxy.

import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { logger } from './utils/logger';
import { requestLogger } from './middleware/logging.middleware';
import { authMiddleware } from './middleware/auth.middleware';
import { registerProxyRoutes } from './routes/proxy.routes';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  // Логирование всех запросов
  app.use(requestLogger);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'gateway' });
  });

  // Rate limiting (общий на все /api)
  const apiLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Слишком много запросов, попробуйте позже' },
  });
  app.use('/api', apiLimiter);

  // Централизованная JWT-проверка (кроме публичных auth-эндпоинтов)
  app.use('/api', authMiddleware);

  // Прокси на сервисы
  registerProxyRoutes(app);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Маршрут не найден' });
  });

  return app;
}

function main(): void {
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`API Gateway listening on :${env.PORT}`, {
      identity: env.IDENTITY_URL,
      org: env.ORG_URL,
      case: env.CASE_URL,
      agreement: env.AGREEMENT_URL,
      scheduler: env.SCHEDULER_URL,
      comm: env.COMM_URL,
    });
  });

  const shutdown = (signal: string): void => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  main();
}
