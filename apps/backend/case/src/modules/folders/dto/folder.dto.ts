// Zod-схемы folders-модуля (папки для группировки дел).

import { z } from 'zod';

export const createFolderSchema = z.object({
  name: z
    .string({ required_error: 'Название папки обязательно' })
    .trim()
    .min(1, 'Название папки не может быть пустым')
    .max(100, 'Название папки слишком длинное (максимум 100 символов)'),
});

export const updateFolderSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Название папки не может быть пустым')
      .max(100, 'Название папки слишком длинное (максимум 100 символов)'),
  })
  .partial()
  .refine((dto) => Object.keys(dto).length > 0, {
    message: 'Не передано ни одного изменяемого поля',
  });

export const folderIdParamsSchema = z.object({
  id: z.string().uuid('Некорректный идентификатор папки'),
});

export type CreateFolderDto = z.infer<typeof createFolderSchema>;
export type UpdateFolderDto = z.infer<typeof updateFolderSchema>;
