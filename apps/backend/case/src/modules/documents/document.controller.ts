// Контроллеры documents-модуля. Загрузка — multipart/form-data,
// поле формы «file» (можно несколько файлов, максимум 10, лимит — 10 МБ).

import fs from 'node:fs';
import type { Request, Response, NextFunction } from 'express';
import * as documentService from './document.service';
import { documentIdParamsSchema, caseIdParamsSchema } from '../cases/dto/case.dto';
import { loadActor } from '../../utils/actor';
import { badRequest } from '../../utils/http-errors';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

export const upload = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = caseIdParamsSchema.parse(req.params);
  // upload.array() кладёт массив в req.files (тип — из augmentation @types/multer)
  const files: Express.Multer.File[] = Array.isArray(req.files) ? req.files : [];
  if (files.length === 0) {
    throw badRequest('Не передано ни одного файла (поле формы «file»)');
  }
  const result = await documentService.uploadDocuments(
    actor,
    id,
    files.map((f) => ({
      originalname: f.originalname,
      path: f.path,
      size: f.size,
      mimetype: f.mimetype,
    })),
  );
  res.status(201).json(result);
});

export const list = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = caseIdParamsSchema.parse(req.params);
  const result = await documentService.listDocuments(actor, id);
  res.json(result);
});

/** Отдача файла: поток с диска, Content-Disposition: attachment (защита от XSS в svg/html). */
export const download = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id, documentId } = documentIdParamsSchema.parse(req.params);
  const { document, filePath } = await documentService.getDocumentForDownload(
    actor,
    id,
    documentId,
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(document.fileName)}`,
  );
  res.setHeader('Content-Type', document.mimeType);
  res.setHeader('Content-Length', String(document.fileSize));
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    // Файл могли удалить с диска напрямую — не роняем процесс
    if (!res.headersSent) {
      res.status(404).json({ error: 'Файл не найден на диске' });
    } else {
      res.end();
    }
  });
  stream.pipe(res);
});

export const remove = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id, documentId } = documentIdParamsSchema.parse(req.params);
  await documentService.deleteDocument(actor, id, documentId);
  res.json({ success: true });
});
