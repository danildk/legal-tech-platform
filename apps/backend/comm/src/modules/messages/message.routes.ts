// Роуты messages-модуля. Внешний префикс — /api/messages (gateway без rewrite).
// Порядок: фиксированные сегменты (notifications, unread-count) объявлены
// ДО параметрического /:id, uuid-схема дополнительно страхует.

import { Router } from 'express';
import * as controller from './message.controller';
import { notificationsRouter } from '../notifications/notification.routes';

export const messagesRouter: Router = Router();

messagesRouter.use(controller.requireAuthHandler);

// Уведомления (внутри префикса comm-сервиса — см. комментарий в dto)
messagesRouter.use('/notifications', notificationsRouter);

// FR 6.2: счётчик непрочитанных — для бейджа
messagesRouter.get('/unread-count', controller.unreadCount);

// FR 6.1, FR 6.2: сообщения
messagesRouter.post('/', controller.create);
messagesRouter.get('/', controller.list);
messagesRouter.get('/:id', controller.get);
messagesRouter.patch('/:id/read', controller.markRead);
messagesRouter.delete('/:id', controller.remove);
