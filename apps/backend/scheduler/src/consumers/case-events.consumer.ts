// Потребитель case_events.case_created (опциональная интеграция ТЗ):
// при заведении дела автоматически создаёт задачу его владельцу
// «Ознакомиться с делом …». Идемпотентность: если задача для этого дела
// уже создана — событие просто подтверждается.

import { prisma } from '@legaltech/db';
import { logger } from '../utils/logger';
import { startSubscriptions } from '../utils/amqp-subscriber';

/** Контракт события case_events.case_created (публикует case-сервис). */
interface CaseCreatedEvent {
  id: string;
  title: string;
  type: string;
  userId: string;
  orgId: string | null;
  createdAt: string;
}

const AUTO_TASK_TITLE_PREFIX = 'Ознакомиться с делом';
const QUEUE = 'scheduler.case_events.case_created';

function autoTitle(caseTitle: string): string {
  return `${AUTO_TASK_TITLE_PREFIX} «${caseTitle}»`;
}

async function handleCaseCreated(payload: unknown): Promise<void> {
  const event = payload as Partial<CaseCreatedEvent>;
  if (
    typeof event?.id !== 'string' ||
    typeof event?.userId !== 'string' ||
    typeof event?.title !== 'string'
  ) {
    logger.warn('Malformed case_created event', { payload });
    return; // ack: битые события не ретраим
  }

  const existing = await prisma.task.findFirst({
    where: { caseId: event.id, userId: event.userId, title: autoTitle(event.title) },
    select: { id: true },
  });
  if (existing !== null) {
    logger.info('Auto task already exists, skipping', { caseId: event.id });
    return;
  }

  await prisma.task.create({
    data: {
      title: autoTitle(event.title),
      description: 'Задача создана автоматически при заведении дела',
      caseId: event.id,
      userId: event.userId,
    },
  });
  logger.info('Auto task created for case', { caseId: event.id, userId: event.userId });
}

export function startCaseEventsConsumer(): { stop: () => Promise<void> } {
  return startSubscriptions('scheduler', [
    {
      exchange: 'case_events',
      queue: QUEUE,
      bindings: ['case_created'],
      handler: handleCaseCreated,
    },
  ]);
}
