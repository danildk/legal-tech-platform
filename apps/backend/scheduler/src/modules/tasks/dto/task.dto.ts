// Zod-схемы tasks-модуля (задачи, FR 3.1, FR 3.2).

import { z } from 'zod';

export const createTaskSchema = z.object({
  title: z
    .string({ required_error: 'Название задачи обязательно' })
    .trim()
    .min(2, 'Название задачи должно содержать минимум 2 символа')
    .max(200, 'Название задачи слишком длинное (максимум 200 символов)'),
  description: z.string().max(20_000, 'Описание слишком длинное').nullish(),
  dueDate: z.coerce
    .date({ invalid_type_error: 'Некорректная дата (ожидается ISO 8601)' })
    .nullish(),
  caseId: z.string().uuid('Некорректный идентификатор дела').nullish(),
});

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Название задачи должно содержать минимум 2 символа')
      .max(200, 'Название задачи слишком длинное (максимум 200 символов)'),
    description: z.string().max(20_000, 'Описание слишком длинное').nullish(),
    dueDate: z.coerce
      .date({ invalid_type_error: 'Некорректная дата (ожидается ISO 8601)' })
      .nullish(),
    caseId: z.string().uuid('Некорректный идентификатор дела').nullish(),
    isCompleted: z.boolean({ invalid_type_error: 'isCompleted должен быть boolean' }),
  })
  .partial()
  .refine((dto) => Object.keys(dto).length > 0, {
    message: 'Не передано ни одного изменяемого поля',
  });

export const TASK_STATUSES = ['active', 'completed'] as const;

export const listTasksQuerySchema = z.object({
  status: z.enum(TASK_STATUSES, {
    errorMap: () => ({ message: 'status должен быть active или completed' }),
  }).optional(),
  caseId: z.string().uuid('Некорректный идентификатор дела').optional(),
  q: z.string().trim().max(200, 'Поисковый запрос слишком длинный').optional(),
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

export const taskIdParamsSchema = z.object({
  id: z.string().uuid('Некорректный идентификатор задачи'),
});

export type CreateTaskDto = z.infer<typeof createTaskSchema>;
export type UpdateTaskDto = z.infer<typeof updateTaskSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
