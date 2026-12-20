// Zod-схемы клиентской валидации форм. Сообщения на русском, согласованы
// с текстами требований (FR-AUTH-*, FR-CASE-*) и DTO бэкенда.

import { z } from 'zod';
import { CASE_STATUSES, CASE_TYPES, AGREEMENT_STATUSES } from './types';

// --- Базовые примитивы ---------------------------------------------------------

export const emailSchema = z
  .string({ required_error: 'Введите адрес электронной почты' })
  .trim()
  .min(1, 'Введите адрес электронной почты')
  .email('Введите корректный адрес электронной почты');

/** Пароль: минимум 8 символов, буквы и цифры (FR-AUTH-08). */
export const passwordSchema = z
  .string({ required_error: 'Введите пароль' })
  .min(8, 'Пароль должен содержать минимум 8 символов, буквы и цифры')
  .refine(
    (value) => /[a-zA-Zа-яА-ЯёЁ]/.test(value) && /\d/.test(value),
    'Пароль должен содержать минимум 8 символов, буквы и цифры',
  );

// --- Auth -------------------------------------------------------------------------

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ required_error: 'Введите пароль' }).min(1, 'Введите пароль'),
  /** Только в режиме «Корпоративный кабинет» (FR-AUTH-03). */
  orgKey: z.string().trim().min(1).max(64).optional(),
});

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(1, 'Введите имя и фамилию').max(200).optional(),
});

/**
 * Форма регистрации с раздельными полями: имя и фамилия вводятся
 * по отдельности (FR-AUTH-02), а на API уходят склеенными в fullName
 * («Имя Фамилия») — контракт /auth/register не меняется.
 */
export const registerFormSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: z.string().trim().min(1, 'Введите имя').max(100, 'Имя слишком длинное'),
  lastName: z.string().trim().min(1, 'Введите фамилию').max(100, 'Фамилия слишком длинная'),
});

export type RegisterFormInput = z.infer<typeof registerFormSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, 'Ссылка недействительна или устарела'),
    newPassword: passwordSchema,
    confirm: z.string(),
  })
  .refine((data) => data.newPassword === data.confirm, {
    path: ['confirm'],
    message: 'Пароли не совпадают',
  });

export const profileSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, 'Введите имя')
    .max(100, 'Имя слишком длинное'),
  lastName: z
    .string()
    .trim()
    .min(1, 'Введите фамилию')
    .max(100, 'Фамилия слишком длинная'),
});

// --- Organization -----------------------------------------------------------------

export const createOrgSchema = z.object({
  name: z
    .string({ required_error: 'Введите название организации' })
    .trim()
    .min(2, 'Название организации должно содержать минимум 2 символа')
    .max(200, 'Название слишком длинное'),
});

export const joinOrgSchema = z.object({
  apiKey: z
    .string({ required_error: 'Введите ключ организации' })
    .trim()
    .min(1, 'Введите ключ организации')
    .max(64, 'Ключ слишком длинный'),
});

// --- Cases -----------------------------------------------------------------------

export const caseTypeSchema = z.enum(CASE_TYPES);
export const caseStatusSchema = z.enum(CASE_STATUSES);
export const agreementStatusSchema = z.enum(AGREEMENT_STATUSES);

export const createCaseSchema = z.object({
  title: z
    .string({ required_error: 'Поле обязательно для заполнения' })
    .trim()
    .min(2, 'Название дела должно содержать минимум 2 символа')
    .max(200, 'Название дела слишком длинное'),
  type: caseTypeSchema,
  folderId: z.string().uuid().nullish(),
});

export const updateCaseSchema = z.object({
  title: z.string().trim().min(2, 'Название дела должно содержать минимум 2 символа').max(200),
  status: caseStatusSchema,
  folderId: z.string().uuid().nullish(),
});

export const notesSchema = z.object({
  notes: z.string().max(100_000, 'Заметки слишком длинные'),
});

// --- Agreements ----------------------------------------------------------------------

export const agreementDateSchema = z
  .string({ required_error: 'Выберите дату' })
  .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Некорректная дата');

export const createAgreementSchema = z
  .object({
    number: z
      .string({ required_error: 'Введите номер соглашения' })
      .trim()
      .min(1, 'Введите номер соглашения')
      .max(100, 'Номер соглашения слишком длинный'),
    caseId: z
      .string({ required_error: 'Выберите дело' })
      .uuid('Некорректный идентификатор дела'),
    clientName: z
      .string({ required_error: 'Введите имя доверителя' })
      .trim()
      .min(1, 'Введите имя доверителя')
      .max(200, 'Имя доверителя слишком длинное'),
    clientDetails: z.string().max(20_000).optional(),
    subject: z
      .string({ required_error: 'Введите предмет поручения' })
      .trim()
      .min(1, 'Введите предмет поручения')
      .max(20_000, 'Предмет поручения слишком длинный'),
    startDate: agreementDateSchema,
    endDate: agreementDateSchema.optional().or(z.literal('')),
  })
  .refine(
    (data) =>
      !data.endDate ||
      new Date(data.endDate).getTime() >= new Date(data.startDate).getTime(),
    {
      path: ['endDate'],
      message: 'Дата окончания не может быть раньше даты начала',
    },
  );

export const updateAgreementSchema = z.object({
  number: z.string().trim().min(1, 'Введите номер соглашения').max(100),
  clientName: z.string().trim().min(1, 'Введите имя доверителя').max(200),
  clientDetails: z.string().trim().max(20_000).nullish(),
  subject: z.string().trim().min(1, 'Введите предмет поручения').max(20_000),
  startDate: agreementDateSchema,
  endDate: agreementDateSchema.nullish(),
  status: agreementStatusSchema,
});

// --- Tasks -------------------------------------------------------------------------

/** Приведение пустой строки к null — дело у задачи необязательно. */
const optionalCaseId = z.preprocess(
  (v) => (v === '' ? null : v),
  z.string().uuid('Некорректный идентификатор дела').nullish(),
);

export const createTaskSchema = z.object({
  title: z
    .string({ required_error: 'Введите название задачи' })
    .trim()
    .min(2, 'Название задачи должно содержать минимум 2 символа')
    .max(200, 'Название задачи слишком длинное'),
  description: z.string().trim().max(20_000).optional().or(z.literal('')),
  /** Дата в формате YYYY-MM-DD (время не входит в контракт). */
  dueDate: z
    .string()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}/.test(v), 'Некорректная дата')
    .optional(),
  caseId: optionalCaseId,
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(2, 'Название задачи должно содержать минимум 2 символа').max(200),
  description: z.string().trim().max(20_000).nullish(),
  dueDate: z.string().nullish(),
  caseId: optionalCaseId,
  isCompleted: z.boolean().optional(),
});

// --- Messages ------------------------------------------------------------------------

export const createMessageSchema = z.object({
  toUserId: z.string({ required_error: 'Выберите получателя' }).uuid('Выберите получателя'),
  subject: z
    .string({ required_error: 'Введите тему сообщения' })
    .trim()
    .min(1, 'Введите тему сообщения')
    .max(200, 'Тема сообщения слишком длинная'),
  body: z
    .string({ required_error: 'Введите текст сообщения' })
    .trim()
    .min(1, 'Введите текст сообщения')
    .max(100_000, 'Текст сообщения слишком длинный'),
});

// --- Вывод типов форм -------------------------------------------------------------------

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type CreateOrgInput = z.infer<typeof createOrgSchema>;
export type JoinOrgInput = z.infer<typeof joinOrgSchema>;
export type CreateCaseInput = z.infer<typeof createCaseSchema>;
export type UpdateCaseInput = z.infer<typeof updateCaseSchema>;
export type CreateAgreementInput = z.infer<typeof createAgreementSchema>;
export type UpdateAgreementInput = z.infer<typeof updateAgreementSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type CreateMessageInput = z.infer<typeof createMessageSchema>;
