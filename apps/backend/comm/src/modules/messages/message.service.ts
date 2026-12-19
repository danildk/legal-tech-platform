// Бизнес-логика messages-модуля: внутренние сообщения между сотрудниками
// ОДНОЙ организации (FR 6.1, FR 6.2). Папки: Входящие/Отправленные
// (folder=inbox|sent). Удаление мягкое — каждая сторона у себя; когда
// удалили обе стороны, запись вычищается физически.
//
// Событие RabbitMQ: message_sent (utils/rabbitmq.ts).

import { prisma } from '@legaltech/db';
import type { Message } from '@prisma/client';
import type { Actor } from '../../utils/actor';
import { badRequest, messageNotFound } from '../../utils/http-errors';
import { publishCommEvent } from '../../utils/rabbitmq';
import { logger } from '../../utils/logger';
import { createNotification } from '../notifications/notification.service';
import type { CreateMessageDto, ListMessagesQuery } from './dto/message.dto';

/** Сообщение с «человеческими» полями отправителя/получателя (для списка). */
export interface MessageView extends Message {
  fromUser: { id: string; email: string; fullName: string | null } | null;
  toUser: { id: string; email: string; fullName: string | null } | null;
}

/** Имена участников организации (для контроля получателя). */
async function fetchUsers(
  ids: string[],
): Promise<Map<string, { orgId: string | null }>> {
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, orgId: true },
  });
  const map = new Map<string, { orgId: string | null }>();
  for (const u of users) map.set(u.id, { orgId: u.orgId });
  return map;
}

export async function sendMessage(
  actor: Actor,
  dto: CreateMessageDto,
): Promise<Message> {
  if (dto.toUserId === actor.userId) {
    throw badRequest('Нельзя отправить сообщение самому себе');
  }

  const users = await fetchUsers([actor.userId, dto.toUserId]);
  const recipient = users.get(dto.toUserId);
  if (recipient === undefined) {
    throw badRequest('Получатель не найден');
  }
  // FR 6.1: сообщения — только между сотрудниками ОДНОЙ организации
  if (actor.orgId === null) {
    throw badRequest('Внутренние сообщения доступны только в контексте организации');
  }
  if (recipient.orgId !== actor.orgId) {
    throw badRequest('Получатель не состоит в вашей организации');
  }

  const created = await prisma.message.create({
    data: {
      fromUserId: actor.userId,
      toUserId: dto.toUserId,
      subject: dto.subject,
      body: dto.body,
    },
  });

  // Уведомление получателю (тип message_received — см. схему Notification)
  await createNotification({
    userId: created.toUserId,
    type: 'message_received',
    title: 'Новое сообщение',
    message: `От вас ожидают ответа: «${created.subject}»`,
    metadata: { messageId: created.id, fromUserId: created.fromUserId },
  });

  await publishCommEvent('message_sent', {
    id: created.id,
    fromUserId: created.fromUserId,
    toUserId: created.toUserId,
    subject: created.subject,
    createdAt: created.createdAt.toISOString(),
  });

  logger.info('Message sent', {
    messageId: created.id,
    from: actor.userId,
    to: created.toUserId,
  });
  return created;
}

/** Фильтр видимости сообщения для папки: чужое — «не найдено». */
async function getMessageFor(userId: string, id: string): Promise<Message> {
  const message = await prisma.message.findUnique({ where: { id } });
  if (message === null) {
    throw messageNotFound();
  }
  if (message.fromUserId !== userId && message.toUserId !== userId) {
    throw messageNotFound(); // не раскрываем чужую переписку
  }
  return message;
}

/** Пара userId → краткий профиль (для подписей в списке). */
async function userProfiles(
  ids: string[],
): Promise<Map<string, { id: string; email: string; fullName: string | null }>> {
  const unique = [...new Set(ids)];
  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, email: true, fullName: true },
  });
  const map = new Map<string, { id: string; email: string; fullName: string | null }>();
  for (const u of users) map.set(u.id, { id: u.id, email: u.email, fullName: u.fullName });
  return map;
}

export async function listMessages(
  actor: Actor,
  query: ListMessagesQuery,
): Promise<{ messages: MessageView[]; total: number }> {
  const isFolderInbox = query.folder === 'inbox';
  const baseWhere = isFolderInbox
    ? { toUserId: actor.userId, isDeletedByReceiver: false }
    : { fromUserId: actor.userId, isDeletedBySender: false };
  const where = {
    ...baseWhere,
    ...(isFolderInbox && query.unreadOnly ? { isRead: false } : {}),
  };

  const [rows, total] = await prisma.$transaction([
    prisma.message.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      skip: query.offset,
    }),
    prisma.message.count({ where }),
  ]);

  const profiles = await userProfiles(
    rows.flatMap((m) => [m.fromUserId, m.toUserId]),
  );
  const messages: MessageView[] = rows.map((m) => ({
    ...m,
    fromUser: profiles.get(m.fromUserId) ?? null,
    toUser: profiles.get(m.toUserId) ?? null,
  }));
  return { messages, total };
}

export async function getUnreadCount(actor: Actor): Promise<number> {
  return prisma.message.count({
    where: { toUserId: actor.userId, isRead: false, isDeletedByReceiver: false },
  });
}

/**
 * Карточка сообщения. Получатель при чтении автоматически помечает
 * сообщение прочитанным (FR 6.2) — если оно ещё не прочитано.
 */
export async function getMessage(actor: Actor, id: string): Promise<MessageView> {
  const message = await getMessageFor(actor.userId, id);

  let result: Message = message;
  if (message.toUserId === actor.userId && !message.isRead) {
    result = await prisma.message.update({
      where: { id: message.id },
      data: { isRead: true },
    });
  }
  const profiles = await userProfiles([result.fromUserId, result.toUserId]);
  return {
    ...result,
    fromUser: profiles.get(result.fromUserId) ?? null,
    toUser: profiles.get(result.toUserId) ?? null,
  };
}

/** Явная отметка прочтения (например, из списка без открытия карточки). */
export async function markRead(
  actor: Actor,
  id: string,
  isRead: boolean,
): Promise<Message> {
  const message = await getMessageFor(actor.userId, id);
  if (message.toUserId !== actor.userId) {
    throw badRequest('Отметку прочтения может ставить только получатель');
  }
  return prisma.message.update({ where: { id: message.id }, data: { isRead } });
}

/**
 * Мягкое удаление (FR 6.2): отправитель/получатель удаляет «у себя»;
 * когда удалено обеими сторонами — запись удаляется физически.
 */
export async function deleteMessage(actor: Actor, id: string): Promise<void> {
  const message = await getMessageFor(actor.userId, id);

  const isSender = message.fromUserId === actor.userId;
  const data = isSender
    ? { isDeletedBySender: true }
    : { isDeletedByReceiver: true };

  const updated = await prisma.message.update({ where: { id: message.id }, data });
  if (updated.isDeletedBySender && updated.isDeletedByReceiver) {
    await prisma.message.delete({ where: { id: updated.id } });
  }
  logger.info('Message deleted', { messageId: id, by: actor.userId, side: isSender ? 'sender' : 'receiver' });
}
