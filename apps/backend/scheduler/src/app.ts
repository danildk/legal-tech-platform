// Scheduler-сервис: задачи и cron-напоминания о дедлайнах.
// Слушает PORT (по умолчанию 4005). Префикс API: /api/tasks
// (gateway проксирует /api/tasks/* БЕЗ rewrite).
//
// Маршруты:
//   POST   /api/tasks        — создать задачу
//   GET    /api/tasks        — список задач пользователя (+фильтры)
//   GET    /api/tasks/:id    — карточка
//   PATCH  /api/tasks/:id    — обновление (перенос dueDate сбрасывает напоминание)
//   DELETE /api/tasks/:id    — удалить
//
// Фоновые процессы:
//   • reminder.worker: каждую минуту публикует task_reminder (scheduler_events)
//     для задач с dueDate в ближайший час;
//   • case-events.consumer: case_created → автозадача владельцу дела.

import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { logger } from './utils/logger';
import { tasksRouter } from './modules/tasks/task.routes';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { closeRabbitMQ } from './utils/rabbitmq';
import { startReminderWorker, stopReminderWorker } from './workers/reminder.worker';
import { startCaseEventsConsumer } from './consumers/case-events.consumer';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'scheduler' });
  });

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });
  app.use(limiter);

  app.use('/api/tasks', tasksRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function main(): void {
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Scheduler service listening on :${env.PORT}`, { nodeEnv: env.NODE_ENV });
  });

  // Фоновые процессы: cron-воркер + подписка на case_created
  startReminderWorker();
  const caseConsumer = startCaseEventsConsumer();

  const shutdown = (signal: string): void => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    server.close(async () => {
      stopReminderWorker();
      await caseConsumer.stop();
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
