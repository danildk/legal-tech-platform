// Бизнес-логика documents-модуля: метаданные в БД + файлы на диске
// (uploads/{caseId}/{documentId}{ext}). Права: просмотр/загрузка —
// все, кто видит дело; удаление — владелец дела или админ организации.

import { randomUUID } from 'node:crypto';
import { prisma } from '@legaltech/db';
import type { Document } from '@prisma/client';
import type { Actor } from '../../utils/actor';
import { canManageCase, canViewCase } from '../../utils/case-access';
import { caseNotFound, documentNotFound, forbidden } from '../../utils/http-errors';
import {
  documentPath,
  persistUploadedFile,
  removeFile,
} from '../../utils/storage';
import { logger } from '../../utils/logger';

export interface UploadedFileMeta {
  originalname: string;
  path: string;
  size: number;
  mimetype: string;
}

/** Загружает дело и проверяет право view (все операции с документами — через дело). */
async function getCaseForView(actor: Actor, caseId: string) {
  const caseData = await prisma.case.findUnique({ where: { id: caseId } });
  if (caseData === null || !canViewCase(actor, caseData)) {
    throw caseNotFound();
  }
  return caseData;
}

export async function listDocuments(
  actor: Actor,
  caseId: string,
): Promise<{ documents: Document[] }> {
  await getCaseForView(actor, caseId);
  const documents = await prisma.document.findMany({
    where: { caseId },
    orderBy: { createdAt: 'desc' },
  });
  return { documents };
}

export async function uploadDocuments(
  actor: Actor,
  caseId: string,
  files: UploadedFileMeta[],
): Promise<{ documents: Document[] }> {
  const caseData = await getCaseForView(actor, caseId);

  const documents: Document[] = [];
  for (const file of files) {
    const documentId = randomUUID();
    // Переносим файл из временного имени multer'а в детерминированное
    await persistUploadedFile(caseId, file.path, documentId, file.originalname);
    const created = await prisma.document.create({
      data: {
        id: documentId,
        caseId: caseData.id,
        fileName: file.originalname,
        fileUrl: `/api/cases/${caseData.id}/documents/${documentId}`,
        fileSize: file.size,
        mimeType: file.mimetype,
      },
    });
    documents.push(created);
  }
  logger.info('Documents uploaded', {
    caseId,
    count: documents.length,
    by: actor.userId,
  });
  return { documents };
}

/** Документ + проверка, что он принадлежит указанному делу. */
async function getDocument(caseId: string, documentId: string): Promise<Document> {
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (document === null || document.caseId !== caseId) {
    throw documentNotFound();
  }
  return document;
}

export async function getDocumentForDownload(
  actor: Actor,
  caseId: string,
  documentId: string,
): Promise<{ document: Document; filePath: string }> {
  await getCaseForView(actor, caseId);
  const document = await getDocument(caseId, documentId);
  const filePath = documentPath(caseId, document.id, document.fileName);
  return { document, filePath };
}

export async function deleteDocument(
  actor: Actor,
  caseId: string,
  documentId: string,
): Promise<void> {
  const caseData = await prisma.case.findUnique({ where: { id: caseId } });
  if (caseData === null || !canViewCase(actor, caseData)) {
    throw caseNotFound();
  }
  if (!canManageCase(actor, caseData)) {
    throw forbidden('Удалять файлы может только владелец дела или администратор организации');
  }
  const document = await getDocument(caseId, documentId);
  await prisma.document.delete({ where: { id: document.id } });
  await removeFile(documentPath(caseId, document.id, document.fileName));
  logger.info('Document deleted', { caseId, documentId, by: actor.userId });
}
