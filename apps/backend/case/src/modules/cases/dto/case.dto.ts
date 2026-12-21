// Zod-схемы cases-модуля (валидация запросов, сообщения на русском).

import { z } from 'zod';

/** Типы дел (FR-CASE-02): личное / корпоративное. */
export const CASE_TYPES = ['personal', 'corporate'] as const;
/** Статусы дела (FR-CASE-02). */
export const CASE_STATUSES = ['new', 'in_progress', 'paused', 'completed'] as const;

const caseTypeSchema = z.enum(CASE_TYPES, {
  errorMap: () => ({
    message: 'Тип дела должен быть personal (личное) или corporate (корпоративное)',
  }),
});

const caseStatusSchema = z.enum(CASE_STATUSES, {
  errorMap: () => ({
    message: 'Статус дела должен быть new, in_progress, paused или completed',
  }),
});

export const createCaseSchema = z.object({
  title: z
    .string({ required_error: 'Название дела обязательно' })
    .trim()
    .min(2, 'Название дела должно содержать минимум 2 символа')
    .max(200, 'Название дела слишком длинное (максимум 200 символов)'),
  type: caseTypeSchema,
  status: caseStatusSchema.optional(),
  notes: z.string().max(100_000, 'Заметки слишком длинные').optional(),
  folderId: z.string().uuid('Некорректный идентификатор папки').nullish(),
});

// Тип дела и организация после создания не меняются (FR-CASE-02):
// смена типа ломает права доступа, смена orgId — тенантность.
export const updateCaseSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Название дела должно содержать минимум 2 символа')
      .max(200, 'Название дела слишком длинное (максимум 200 символов)'),
    status: caseStatusSchema,
    notes: z.string().max(100_000, 'Заметки слишком длинные'),
    folderId: z.string().uuid('Некорректный идентификатор папки').nullish(),
  })
  .partial()
  .refine((dto) => Object.keys(dto).length > 0, {
    message: 'Не передано ни одного изменяемого поля',
  });

/** Автосохранение заметок (FR-CASE-03): бэк — просто PATCH. */
export const saveNotesSchema = z.object({
  notes: z
    .string({ required_error: 'Поле notes обязательно' })
    .max(100_000, 'Заметки слишком длинные'),
});

export const changeStatusSchema = z.object({
  status: caseStatusSchema,
});

export const listCasesQuerySchema = z.object({
  type: caseTypeSchema.optional(),
  status: caseStatusSchema.optional(),
  folderId: z.string().uuid('Некорректный идентификатор папки').optional(),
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

export const caseIdParamsSchema = z.object({
  id: z.string().uuid('Некорректный идентификатор дела'),
});

export const documentIdParamsSchema = z.object({
  id: z.string().uuid('Некорректный идентификатор дела'),
  documentId: z.string().uuid('Некорректный идентификатор документа'),
});

export type CreateCaseDto = z.infer<typeof createCaseSchema>;
export type UpdateCaseDto = z.infer<typeof updateCaseSchema>;
export type SaveNotesDto = z.infer<typeof saveNotesSchema>;
export type ChangeStatusDto = z.infer<typeof changeStatusSchema>;
export type ListCasesQuery = z.infer<typeof listCasesQuerySchema>;
