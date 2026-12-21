// Роуты documents-модуля. Внешний префикс — /api/cases/:id/documents
// (gateway проксирует без rewrite).

import { Router } from 'express';
import multer from 'multer';
import * as controller from './document.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import { MAX_FILE_SIZE_BYTES, MAX_FILES_PER_REQUEST } from '../../config/env';
import {
  multerDestination,
  multerFilename,
} from '../../utils/storage';

// Хранилище: файлы сразу пишутся в uploads/{caseId}/ (destination берёт
// req.params.id — доступен, т.к. multer подключён внутри параметризованного роута)
const upload = multer({
  storage: multer.diskStorage({
    destination: multerDestination,
    filename: multerFilename,
  }),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_REQUEST,
  },
});

// mergeParams: роутер смонтирован в app.ts как app.use('/api/cases/:id/documents'),
// поэтому req.params.id из родительского пути нужно объединить с локальными
// параметрами (:documentId) — иначе доступ к делу потеряется.
export const documentsRouter: Router = Router({ mergeParams: true });

documentsRouter.use(requireAuth);

// FR-CASE-04: загрузка файлов (multipart, поле «file», до 10 файлов по 10 МБ)
documentsRouter.post(
  '/',
  upload.array('file', MAX_FILES_PER_REQUEST),
  controller.upload,
);

documentsRouter.get('/', controller.list);
documentsRouter.get('/:documentId', controller.download);
documentsRouter.delete('/:documentId', controller.remove);
