// Case-сервис: дела, типизация, статусы, заметки, файлы, папки.
// Слушает PORT (по умолчанию 4003). Префикс API: /api/cases
// (gateway проксирует /api/cases/* БЕЗ rewrite — путь приходит как есть).
//
// Маршруты:
//   POST   /api/cases                    — создать дело
//   GET    /api/cases                    — список видимых дел (+фильтры)
//   GET    /api/cases/:id                — карточка дела
//   PATCH  /api/cases/:id                — обновление (без type/orgId)
//   PATCH  /api/cases/:id/notes          — автосохранение заметок (FR-CASE-03)
//   PATCH  /api/cases/:id/status         — смена статуса (+событие)
//   DELETE /api/cases/:id                — удалить (владелец/админ)
//   POST   /api/cases/:id/documents      — загрузка файлов (multipart «file»)
//   GET    /api/cases/:id/documents      — список документов
//   GET    /api/cases/:id/documents/:doc — скачать документ
//   DELETE /api/cases/:id/documents/:doc — удалить документ
//   POST   /api/cases/folders            — создать папку
//   GET    /api/cases/folders            — список папок
//   PATCH  /api/cases/folders/:id        — переименовать
//   DELETE /api/cases/folders/:id        — удалить (дела сохраняются)

import fs from 'node:fs';
import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { uploadsRoot } from './utils/storage';
import { logger } from './utils/logger';
import { casesRouter } from './modules/cases/case.routes';
import { foldersRouter } from './modules/folders/folder.routes';
import { documentsRouter } from './modules/documents/document.routes';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { closeRabbitMQ } from './utils/rabbitmq';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  // Каталог хранилища файлов дел (uploads/{caseId}/...)
  fs.mkdirSync(uploadsRoot, { recursive: true });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'case' });
  });

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });
  app.use(limiter);

  // Порядок: фиксированные префиксы (/api/cases/folders) — до параметрических
  app.use('/api/cases/folders', foldersRouter);
  app.use('/api/cases/:id/documents', documentsRouter);
  app.use('/api/cases', casesRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function main(): void {
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Case service listening on :${env.PORT}`, { nodeEnv: env.NODE_ENV });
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
