// Email-заглушка (ТЗ: «пока заглушка, просто лог»). Реального SMTP нет —
// identity публикует password_reset_requested в RabbitMQ, comm подписан и
// «отправляет» письмо: пока — структурированный лог. Для продакшена
// достаточно заменить тело sendPasswordResetEmail на реальный транспорт.

import { logger } from './logger';

export async function sendPasswordResetEmail(
  email: string,
  resetLink: string,
): Promise<void> {
  // TODO(продакшен): подключить SMTP/сервис рассылки. MVP — лог.
  logger.info('EMAIL (заглушка): восстановление пароля', {
    to: email,
    subject: 'Восстановление пароля LegalTech',
    resetLink,
  });
}

export async function notifyPasswordChanged(email: string): Promise<void> {
  logger.info('EMAIL (заглушка): пароль изменён', {
    to: email,
    subject: 'Ваш пароль LegalTech изменён',
  });
}
