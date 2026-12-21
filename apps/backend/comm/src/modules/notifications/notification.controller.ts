// Контроллеры notifications-модуля.

import type { Request, Response, NextFunction } from 'express';
import * as notificationService from './notification.service';
import {
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
} from './dto/notification.dto';
import { loadActor } from '../../utils/actor';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

export const list = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const query = listNotificationsQuerySchema.parse(req.query);
  const result = await notificationService.listNotifications(actor, query);
  res.json(result);
});

export const markRead = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = notificationIdParamsSchema.parse(req.params);
  const notification = await notificationService.markNotificationRead(actor, id);
  res.json({ notification });
});

export const markAllRead = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const count = await notificationService.markAllNotificationsRead(actor);
  res.json({ success: true, updated: count });
});
