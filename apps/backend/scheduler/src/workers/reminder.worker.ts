// Cron-воркер напоминаний о дедлайнах (FR 3.3).
// Раз в минуту выбирает незавершённые задачи с dueDate в ближайший час,
// у которых ещё не отправлялось напоминание (reminderSentAt IS NULL),
// публикует task_reminder в RabbitMQ и помечает отправку.
//
// Дедупликация: reminderSentAt исключает повторные уведомления об одной
// и той же задаче (окно «час до дедлайна» живёт ~60 минут — без метки
// воркер слал бы напоминание каждую минуту). Перенос dueDate сбрасывает
// метку — пользователь получит напоминание о новом сроке.

import { prisma } from '@legaltech/db';
import { REMINDER_INTERVAL_MS, REMINDER_WINDOW_MS } from '../config/env';
import { logger } from '../utils/logger';
import { publishSchedulerEvent } from '../utils/rabbitmq';

let timer: NodeJS.Timeout | null = null;
let running = false;

async function checkAndRemind(): Promise<void> {
  if (running) return; // защита от наложения запусков при медленных запросах
  running = true;
  try {
    const now = new Date();
    const windowEnd = new Date(now.getTime() + REMINDER_WINDOW_MS);

    const due = await prisma.task.findMany({
      where: {
        isCompleted: false,
        dueDate: { gte: now, lte: windowEnd },
        reminderSentAt: null,
      },
      select: { id: true, userId: true, title: true, dueDate: true },
    });

    for (const task of due) {
      // Публикация с внутренним ретраем; помечаем сразу, чтобы не дублировать
      await publishSchedulerEvent('task_reminder', {
        taskId: task.id,
        userId: task.userId,
        title: task.title,
        dueDate: task.dueDate === null ? null : task.dueDate.toISOString(),
      });
      await prisma.task.update({
        where: { id: task.id },
        data: { reminderSentAt: now },
      });
    }

    if (due.length > 0) {
      logger.info('Reminder worker published reminders', { count: due.length });
    }
  } catch (err) {
    logger.error('Reminder worker failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    running = false;
  }
}

export function startReminderWorker(): void {
  // Первый прогон — через 15 секунд (даём БД/брокеру подняться),
  // далее — каждую минуту.
  const firstRun = setTimeout(() => {
    void checkAndRemind();
  }, 15_000);
  timer = setInterval(() => {
    void checkAndRemind();
  }, REMINDER_INTERVAL_MS);
  logger.info('Reminder worker scheduled', {
    intervalMs: REMINDER_INTERVAL_MS,
    windowMs: REMINDER_WINDOW_MS,
  });
  firstRun.unref();
  timer.unref();
}

export function stopReminderWorker(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
}
