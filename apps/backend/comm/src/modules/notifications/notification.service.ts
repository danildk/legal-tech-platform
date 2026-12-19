// Бизнес-логика notifications-модуля: уведомления пользователя.
// Порождаются: событиями RabbitMQ (task_reminder, case_status_changed,
// agreement_updated), собственными событиями comm (message_received).

import { prisma } from '@legaltech/db';
import type { Notification, Prisma } from '@prisma/client';
import type { Actor } from '../../utils/actor';
import { notificationNotFound } from '../../utils/http-errors';
import type { ListNotificationsQuery } from './dto/notification.dto';

export type NotificationType =
  | 'task_reminder'
  | 'case_status_changed'
  | 'message_received'
  | 'agreement_updated';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
}

/** Создание уведомления (внутренний API comm-сервиса + потребители). */
export async function createNotification(
  input: CreateNotificationInput,
): Promise<Notification> {
  const notification = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
  return notification;
}

export async function listNotifications(
  actor: Actor,
  query: ListNotificationsQuery,
): Promise<{ notifications: Notification[]; total: number }> {
  const where = {
    userId: actor.userId,
    ...(query.unreadOnly ? { isRead: false } : {}),
  };
  const [notifications, total] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      skip: query.offset,
    }),
    prisma.notification.count({ where }),
  ]);
  return { notifications, total };
}

export async function markNotificationRead(
  actor: Actor,
  id: string,
): Promise<Notification> {
  const notification = await prisma.notification.findUnique({ where: { id } });
  if (notification === null || notification.userId !== actor.userId) {
    throw notificationNotFound();
  }
  return prisma.notification.update({ where: { id }, data: { isRead: true } });
}

export async function markAllNotificationsRead(actor: Actor): Promise<number> {
  const result = await prisma.notification.updateMany({
    where: { userId: actor.userId, isRead: false },
    data: { isRead: true },
  });
  return result.count;
}
