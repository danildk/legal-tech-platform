// Zod-схемы запросов auth-модуля (валидация на бэке, FR-AUTH-05/08).

import { z } from 'zod';

/** Email-формат: локальная часть + домен, проверяется на бэке (FR-AUTH-05). */
export const emailSchema = z
  .string({ required_error: 'Email обязателен' })
  .trim()
  .toLowerCase()
  .email('Некорректный формат Email');

/** Пароль: минимум 8 символов, буквы и цифры (FR-AUTH-08). */
export const passwordSchema = z
  .string({ required_error: 'Пароль обязателен' })
  .min(8, 'Пароль должен содержать минимум 8 символов, буквы и цифры')
  .refine(
    (value) => /[a-zA-Zа-яА-ЯёЁ]/.test(value) && /\d/.test(value),
    'Пароль должен содержать минимум 8 символов, буквы и цифры',
  );

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(1).max(200).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Неверный Email или пароль'),
  // Корпоративный контекст (FR-AUTH-03): ключ организации обязателен
  // только когда фронт работает в режиме «Корпоративный кабинет».
  orgKey: z.string().trim().min(1).max(64).optional(),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Ссылка недействительна или устарела'),
  newPassword: passwordSchema,
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
export type ForgotPasswordDto = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordDto = z.infer<typeof resetPasswordSchema>;
export type RefreshDto = z.infer<typeof refreshSchema>;
