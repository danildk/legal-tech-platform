// Роуты notifications-модуля (монтируется в /api/messages/notifications).

import { Router } from 'express';
import * as controller from './notification.controller';
import { requireAuth } from '../../middleware/auth.middleware';

export const notificationsRouter: Router = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', controller.list);
notificationsRouter.patch('/read-all', controller.markAllRead);
notificationsRouter.patch('/:id/read', controller.markRead);
