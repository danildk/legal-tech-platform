// Локальное хранение файлов дел: uploads/{caseId}/{documentId}.{ext} (FR-CASE-04).
//
// Схема именования: имя файла на диске = {documentId}{safeExt(originalName)}.
// Оно детерминированно восстанавливается из строки Document (id + fileName),
// поэтому дополнительная колонка «имя на диске» не нужна.
// В БД хранятся только метаданные; содержимое живёт на диске case-сервиса
// (в docker-compose каталог монтируется в volume legaltech_uploads).

import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { env } from '../config/env';
import { logger } from './logger';

/** Абсолютный корень хранилища (env.UPLOADS_DIR относительно cwd). */
export const uploadsRoot: string = path.resolve(env.UPLOADS_DIR);

/** Каталог файлов конкретного дела. */
export function caseDir(caseId: string): string {
  return path.join(uploadsRoot, caseId);
}

/** Оставляет только безопасное расширение: [a-z0-9], до 16 символов. */
export function safeExtension(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  if (ext === '') return '';
  const cleaned = ext.replace(/[^a-z0-9]/g, '').slice(0, 16);
  return cleaned === '' ? '' : `.${cleaned}`;
}

/** Имя файла на диске для документа (детерминированное). */
export function storedNameFor(documentId: string, originalName: string): string {
  return `${documentId}${safeExtension(originalName)}`;
}

/** Абсолютный путь к файлу документа. */
export function documentPath(caseId: string, documentId: string, originalName: string): string {
  return path.join(caseDir(caseId), storedNameFor(documentId, originalName));
}

/** multer destination: uploads/{caseId} (id доступен в req.params роута). */
export function multerDestination(
  req: Request,
  _file: unknown,
  cb: (err: Error | null, dir: string) => void,
): void {
  const caseId = req.params.id ?? '';
  const dir = caseDir(caseId);
  fs.mkdir(dir, { recursive: true }, (err) => cb(err, dir));
}

/** multer filename: временное имя (уникальное), финальное — после rename. */
export function multerFilename(
  _req: unknown,
  file: { originalname?: string },
  cb: (err: Error | null, name: string) => void,
): void {
  const original = typeof file.originalname === 'string' ? file.originalname : 'file';
  cb(null, `${randomUUID()}${safeExtension(original)}`);
}

/**
 * Финализирует загруженный файл: переименовывает временное имя multer'а
 * в детерминированное {documentId}{ext}. Возвращает имя на диске.
 */
export async function persistUploadedFile(
  caseId: string,
  tempPath: string,
  documentId: string,
  originalName: string,
): Promise<string> {
  const storedName = storedNameFor(documentId, originalName);
  const finalPath = path.join(caseDir(caseId), storedName);
  await fsp.rename(tempPath, finalPath);
  return storedName;
}

/** Удаляет файл, молча пропуская его отсутствие (диск мог быть очищен). */
export async function removeFile(filePath: string): Promise<void> {
  try {
    await fsp.unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.error('Failed to remove document file', { filePath, error: String(err) });
    }
  }
}

/** Удаляет весь каталог дела (при удалении дела — БД-каскад ФС не трогает). */
export async function removeCaseDir(caseId: string): Promise<void> {
  try {
    await fsp.rm(caseDir(caseId), { recursive: true, force: true });
  } catch (err) {
    logger.error('Failed to remove case uploads dir', { caseId, error: String(err) });
  }
}
