// Zod-схемы notifications-модуля (уведомления пользователя).
// Эндпоинты уведомлений живут под /api/messages/notifications —
// gateway проксирует на comm только префикс /api/messages/*,
// сам gateway по условию задачи не трогаем.

import { z } from 'zod';

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'], { errorMap: () => ({ message: 'unreadOnly должен быть true или false' }) })
    .optional()
    .transform((v) => v === 'true'),
  limit: z.coerce
    .number({ invalid_type_error: 'limit должен быть числом' })
    .int('limit должен быть целым числом')
    .min(1, 'limit должен быть не меньше 1')
    .max(100, 'limit должен быть не больше 100')
    .default(50),
  offset: z.coerce
    .number({ invalid_type_error: 'offset должен быть числом' })
    .int('offset должен быть целым числом')
    .min(0, 'offset должен быть не меньше 0')
    .default(0),
});

export const notificationIdParamsSchema = z.object({
  id: z.string().uuid('Некорректный идентификатор уведомления'),
});

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
