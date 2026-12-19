// Zod-схемы messages-модуля (внутренние сообщения, FR 6.1, FR 6.2).

import { z } from 'zod';

export const createMessageSchema = z.object({
  toUserId: z
    .string({ required_error: 'Необходимо указать получателя (toUserId)' })
    .uuid('Некорректный идентификатор получателя'),
  subject: z
    .string({ required_error: 'Тема сообщения обязательна' })
    .trim()
    .min(1, 'Тема сообщения обязательна')
    .max(200, 'Тема сообщения слишком длинная (максимум 200 символов)'),
  body: z
    .string({ required_error: 'Текст сообщения обязателен' })
    .min(1, 'Текст сообщения обязателен')
    .max(100_000, 'Текст сообщения слишком длинный'),
});

export const MESSAGE_FOLDERS = ['inbox', 'sent'] as const;

export const listMessagesQuerySchema = z.object({
  folder: z.enum(MESSAGE_FOLDERS, {
    errorMap: () => ({ message: 'folder должен быть inbox или sent' }),
  }).default('inbox'),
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

export const messageIdParamsSchema = z.object({
  id: z.string().uuid('Некорректный идентификатор сообщения'),
});

export const markReadSchema = z.object({
  isRead: z.boolean({ invalid_type_error: 'isRead должен быть boolean' }).default(true),
});

export type CreateMessageDto = z.infer<typeof createMessageSchema>;
export type ListMessagesQuery = z.infer<typeof listMessagesQuerySchema>;
