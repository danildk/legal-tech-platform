// Comm-сервис: внутренние сообщения, уведомления, подписки RabbitMQ.
// Слушает PORT (по умолчанию 4006). Префикс API: /api/messages
// (gateway проксирует /api/messages/* БЕЗ rewrite).
//
// Маршруты:
//   POST   /api/messages                         — отправить сообщение
//   GET    /api/messages?folder=inbox|sent       — папка Входящие/Отправленные
//   GET    /api/messages/unread-count            — счётчик непрочитанных
//   GET    /api/messages/:id                     — карточка (получателю — isRead=true)
//   PATCH  /api/messages/:id/read                — отметить прочитанным
//   DELETE /api/messages/:id                     — удалить (мягко, «у себя»)
//   GET    /api/messages/notifications           — список уведомлений
//   PATCH  /api/messages/notifications/read-all   — прочитать все уведомления
//   PATCH  /api/messages/notifications/:id/read — прочитать одно уведомление
//
// Потребители RabbitMQ: auth_events (email-заглушка), scheduler_events
// (task_reminder), case_events (case_status_changed), agreement_events
// (agreement_updated) — создают Notification. Публикация: message_sent.

import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { logger } from './utils/logger';
import { messagesRouter } from './modules/messages/message.routes';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { closeRabbitMQ } from './utils/rabbitmq';
import { startCommConsumers } from './consumers/amqp.consumers';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'comm' });
  });

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });
  app.use(limiter);

  app.use('/api/messages', messagesRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function main(): void {
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`Comm service listening on :${env.PORT}`, { nodeEnv: env.NODE_ENV });
  });

  // Подписки: уведомления + email-заглушки по событиям identity/scheduler/case/agreement
  const consumers = startCommConsumers();

  const shutdown = (signal: string): void => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    server.close(async () => {
      await consumers.stop();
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
