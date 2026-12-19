// Zod-схемы organizations-модуля.

import { z } from 'zod';

export const createOrganizationSchema = z.object({
  name: z
    .string({ required_error: 'Название организации обязательно' })
    .trim()
    .min(2, 'Название организации должно содержать минимум 2 символа')
    .max(200, 'Название организации слишком длинное'),
});

export const joinOrganizationSchema = z.object({
  apiKey: z
    .string({ required_error: 'API-ключ обязателен' })
    .trim()
    .min(1, 'API-ключ обязателен')
    .max(64),
});

export const organizationParamsSchema = z.object({
  id: z.string().uuid('Некорректный идентификатор организации'),
});

export type CreateOrganizationDto = z.infer<typeof createOrganizationSchema>;
export type JoinOrganizationDto = z.infer<typeof joinOrganizationSchema>;
