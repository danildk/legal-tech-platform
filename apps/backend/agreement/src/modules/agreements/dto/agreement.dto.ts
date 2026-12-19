// Zod-схемы agreements-модуля (реестр соглашений, FR 4.1).

import { z } from 'zod';

/** Статусы соглашения. */
export const AGREEMENT_STATUSES = ['active', 'expired'] as const;

const agreementStatusSchema = z.enum(AGREEMENT_STATUSES, {
  errorMap: () => ({
    message: 'Статус соглашения должен быть active или expired',
  }),
});

const dateSchema = z.coerce.date({
  invalid_type_error: 'Некорректная дата (ожидается ISO 8601, например 2026-12-19)',
});

export const createAgreementSchema = z
  .object({
    number: z
      .string({ required_error: 'Номер соглашения обязателен' })
      .trim()
      .min(1, 'Номер соглашения обязателен')
      .max(100, 'Номер соглашения слишком длинный'),
    caseId: z
      .string({ required_error: 'Необходимо указать дело (caseId)' })
      .uuid('Некорректный идентификатор дела'),
    clientName: z
      .string({ required_error: 'Имя клиента обязательно' })
      .trim()
      .min(1, 'Имя клиента обязательно')
      .max(200, 'Имя клиента слишком длинное'),
    clientDetails: z.string().max(20_000, 'Реквизиты клиента слишком длинные').optional(),
    subject: z
      .string({ required_error: 'Предмет соглашения обязателен' })
      .trim()
      .min(1, 'Предмет соглашения обязателен')
      .max(20_000, 'Предмет соглашения слишком длинный'),
    startDate: dateSchema,
    endDate: dateSchema.nullish(),
    status: agreementStatusSchema.optional(),
  })
  .refine(
    (dto) => dto.endDate === undefined || dto.endDate === null || dto.endDate >= dto.startDate,
    { message: 'Дата окончания не может быть раньше даты начала' },
  );

export const updateAgreementSchema = z
  .object({
    number: z.string().trim().min(1, 'Номер соглашения обязателен').max(100, 'Номер соглашения слишком длинный'),
    caseId: z.string().uuid('Некорректный идентификатор дела'),
    clientName: z.string().trim().min(1, 'Имя клиента обязательно').max(200, 'Имя клиента слишком длинное'),
    clientDetails: z.string().max(20_000, 'Реквизиты клиента слишком длинные').nullish(),
    subject: z.string().trim().min(1, 'Предмет соглашения обязателен').max(20_000, 'Предмет соглашения слишком длинный'),
    startDate: dateSchema,
    endDate: dateSchema.nullish(),
    status: agreementStatusSchema,
  })
  .partial()
  .refine((dto) => Object.keys(dto).length > 0, {
    message: 'Не передано ни одного изменяемого поля',
  })
  .refine(
    // Полная пара дат (старая/новая) проверяется в сервисе на реальных значениях;
    // здесь — только когда обе даты пришли в одном запросе
    (dto) =>
      dto.endDate === undefined ||
      dto.endDate === null ||
      dto.startDate === undefined ||
      dto.endDate >= dto.startDate,
    { message: 'Дата окончания не может быть раньше даты начала' },
  );

export const listAgreementsQuerySchema = z.object({
  status: agreementStatusSchema.optional(),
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

export const agreementIdParamsSchema = z.object({
  id: z.string().uuid('Некорректный идентификатор соглашения'),
});

export type CreateAgreementDto = z.infer<typeof createAgreementSchema>;
export type UpdateAgreementDto = z.infer<typeof updateAgreementSchema>;
export type ListAgreementsQuery = z.infer<typeof listAgreementsQuerySchema>;
