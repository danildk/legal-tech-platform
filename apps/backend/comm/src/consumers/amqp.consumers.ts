// Потребители RabbitMQ comm-сервиса. Очереди формата
// <сервис>.<exchange>.<назначение> (HANDOFF §4), durable, direct-exchange'ы.
//
//   auth_events.password_reset_requested → «email» со ссылкой восстановления
//   auth_events.password_changed          → лог/email-заглушка
//   scheduler_events.task_reminder        → Notification пользователю
//   case_events.case_status_changed       → Notification владельцу дела
//   agreement_events.agreement_updated    → Notification автору записи

import { logger } from '../utils/logger';
import { startSubscriptions } from '../utils/amqp-subscriber';
import { createNotification } from '../modules/notifications/notification.service';
import {
  sendPasswordResetEmail,
  notifyPasswordChanged,
} from '../utils/email';

// ---------- Контракты событий (публикаторы — другие сервисы) ----------------

interface PasswordResetRequestedEvent {
  userId: string;
  email: string;
  resetToken: string;
  resetLink: string;
}

interface PasswordChangedEvent {
  userId: string;
  email: string;
  timestamp: string;
}

interface TaskReminderEvent {
  taskId: string;
  userId: string;
  title: string;
  dueDate: string | null;
}

interface CaseStatusChangedEvent {
  id: string;
  title: string;
  type: string;
  userId: string;
  orgId: string | null;
  oldStatus: string;
  newStatus: string;
  changedBy: string;
  changedAt: string;
}

interface AgreementUpdatedEvent {
  id: string;
  number: string;
  userId: string;
  orgId: string | null;
  changedFields: string[];
  changedBy: string;
  changedAt: string;
}

/** Человекочитаемые статусы дела (для текста уведомления). */
const CASE_STATUS_LABELS: Record<string, string> = {
  new: 'Новое',
  in_progress: 'В производстве',
  paused: 'Приостановлено',
  completed: 'Завершено',
};

/** Человекочитаемые имена полей соглашения (для текста уведомления). */
const AGREEMENT_FIELD_LABELS: Record<string, string> = {
  number: 'номер',
  caseId: 'дело',
  clientName: 'клиент',
  clientDetails: 'реквизиты клиента',
  subject: 'предмет',
  startDate: 'дата начала',
  endDate: 'дата окончания',
  status: 'статус',
};

function formatDate(iso: string | null): string {
  if (iso === null) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
}

// ---------- Обработчики -----------------------------------------------------

async function handleAuthEvent(payload: unknown, routingKey: string): Promise<void> {
  if (routingKey === 'password_reset_requested') {
    const event = payload as Partial<PasswordResetRequestedEvent>;
    if (typeof event?.email !== 'string' || typeof event?.resetLink !== 'string') {
      logger.warn('Malformed password_reset_requested', { payload });
      return;
    }
    await sendPasswordResetEmail(event.email, event.resetLink);
    return;
  }
  if (routingKey === 'password_changed') {
    const event = payload as Partial<PasswordChangedEvent>;
    if (typeof event?.email !== 'string') {
      logger.warn('Malformed password_changed', { payload });
      return;
    }
    logger.info('auth_events.password_changed', { userId: event.userId ?? '?' });
    await notifyPasswordChanged(event.email);
  }
}

async function handleTaskReminder(payload: unknown): Promise<void> {
  const event = payload as Partial<TaskReminderEvent>;
  if (typeof event?.taskId !== 'string' || typeof event?.userId !== 'string') {
    logger.warn('Malformed task_reminder', { payload });
    return;
  }
  await createNotification({
    userId: event.userId,
    type: 'task_reminder',
    title: 'Напоминание: срок задачи подходит',
    message: `Задача «${event.title ?? 'без названия'}» — срок ${formatDate(event.dueDate ?? null)}`,
    metadata: { taskId: event.taskId, dueDate: event.dueDate ?? null },
  });
}

async function handleCaseStatusChanged(payload: unknown): Promise<void> {
  const event = payload as Partial<CaseStatusChangedEvent>;
  if (typeof event?.id !== 'string' || typeof event?.userId !== 'string') {
    logger.warn('Malformed case_status_changed', { payload });
    return;
  }
  const statusLabel =
    CASE_STATUS_LABELS[event.newStatus ?? ''] ?? event.newStatus ?? '—';
  await createNotification({
    userId: event.userId,
    type: 'case_status_changed',
    title: 'Изменён статус дела',
    message: `Дело «${event.title ?? ''}» перешло в статус «${statusLabel}»`,
    metadata: {
      caseId: event.id,
      oldStatus: event.oldStatus ?? null,
      newStatus: event.newStatus ?? null,
      changedBy: event.changedBy ?? null,
    },
  });
}

async function handleAgreementUpdated(payload: unknown): Promise<void> {
  const event = payload as Partial<AgreementUpdatedEvent>;
  if (typeof event?.id !== 'string' || typeof event?.userId !== 'string') {
    logger.warn('Malformed agreement_updated', { payload });
    return;
  }
  const fields = (event.changedFields ?? [])
    .map((f) => AGREEMENT_FIELD_LABELS[f] ?? f)
    .join(', ');
  await createNotification({
    userId: event.userId,
    type: 'agreement_updated',
    title: 'Соглашение изменено',
    message: `Соглашение №${event.number ?? '—'} изменено (${fields !== '' ? fields : 'детали недоступны'})`,
    metadata: {
      agreementId: event.id,
      changedFields: event.changedFields ?? [],
      changedBy: event.changedBy ?? null,
    },
  });
}

// ---------- Запуск всех подписок ---------------------------------------------

export function startCommConsumers(): { stop: () => Promise<void> } {
  return startSubscriptions('comm', [
    {
      exchange: 'auth_events',
      queue: 'comm.auth_events.password_reset',
      bindings: ['password_reset_requested', 'password_changed'],
      handler: handleAuthEvent,
    },
    {
      exchange: 'scheduler_events',
      queue: 'comm.scheduler_events.task_reminder',
      bindings: ['task_reminder'],
      handler: handleTaskReminder,
    },
    {
      exchange: 'case_events',
      queue: 'comm.case_events.case_status_changed',
      bindings: ['case_status_changed'],
      handler: handleCaseStatusChanged,
    },
    {
      exchange: 'agreement_events',
      queue: 'comm.agreement_events.agreement_updated',
      bindings: ['agreement_updated'],
      handler: handleAgreementUpdated,
    },
  ]);
}
