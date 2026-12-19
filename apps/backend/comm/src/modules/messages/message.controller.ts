// Контроллеры messages-модуля.

import type { Request, Response, NextFunction } from 'express';
import * as messageService from './message.service';
import {
  createMessageSchema,
  listMessagesQuerySchema,
  messageIdParamsSchema,
  markReadSchema,
} from './dto/message.dto';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware';
import { loadActor } from '../../utils/actor';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

/** Общий middleware аутентификации для роутера. */
export const requireAuthHandler = requireAuth;

export const create = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const dto = createMessageSchema.parse(req.body);
  const created = await messageService.sendMessage(actor, dto);
  res.status(201).json({ message: created });
});

/** Папки: GET /api/messages?folder=inbox|sent (FR 6.2). */
export const list = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const query = listMessagesQuerySchema.parse(req.query);
  const result = await messageService.listMessages(actor, query);
  res.json(result);
});

/** Счётчик непрочитанных (для бейджа на фронтенде). */
export const unreadCount = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const count = await messageService.getUnreadCount(actor);
  res.json({ unreadCount: count });
});

export const get = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = messageIdParamsSchema.parse(req.params);
  const message = await messageService.getMessage(actor, id);
  res.json({ message });
});

export const markRead = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = messageIdParamsSchema.parse(req.params);
  const { isRead } = markReadSchema.parse(req.body);
  const message = await messageService.markRead(actor, id, isRead);
  res.json({ message });
});

export const remove = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = messageIdParamsSchema.parse(req.params);
  await messageService.deleteMessage(actor, id);
  res.json({ success: true });
});
