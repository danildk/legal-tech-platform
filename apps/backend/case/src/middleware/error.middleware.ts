// Централизованный обработчик ошибок (единый контракт: { "error": "текст" }).

import type { ErrorRequestHandler, Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { MulterError } from 'multer';
import { HttpError } from '../utils/http-errors';
import { logger } from '../utils/logger';
import { env } from '../config/env';

export const notFoundHandler = (req: Request, res: Response): void => {
  void req; // метод и путь логируются в gateway
  res.status(404).json({ error: 'Маршрут не найден' });
};

export const errorHandler: ErrorRequestHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    res.status(400).json({
      error: first?.message ?? 'Некорректные данные запроса',
    });
    return;
  }

  // Ошибки загрузки файлов (multer): лимиты и неожиданные поля формы
  if (err instanceof MulterError) {
    const messages: Record<string, string> = {
      LIMIT_FILE_SIZE: `Файл слишком большой (максимум ${env.MAX_FILE_SIZE_MB} МБ)`,
      LIMIT_FILE_COUNT: `Слишком много файлов (максимум 10 за один запрос)`,
      LIMIT_UNEXPECTED_FILE: 'Неожиданное поле файла (ожидается поле «file»)',
    };
    const message = messages[err.code];
    res.status(400).json({
      error: message ?? `Ошибка загрузки файла (${err.code})`,
    });
    return;
  }

  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2002'
  ) {
    res.status(400).json({ error: 'Нарушение уникальности данных' });
    return;
  }

  // FK-ограничение (например, удаление дела, на которое ссылаются соглашения)
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2003'
  ) {
    res.status(400).json({ error: 'Нельзя удалить запись: есть связанные данные' });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  logger.error('Unhandled error', {
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  });
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
};
