// Бизнес-логика folders-модуля: папки для группировки дел пользователя.
// Папка всегда личная (userId); при удалении папки дела сохраняются —
// их folderId сбрасывается в null (ON DELETE SET NULL в схеме).

import { prisma } from '@legaltech/db';
import type { Folder } from '@prisma/client';
import type { Actor } from '../../utils/actor';
import { folderNotFound } from '../../utils/http-errors';
import type { CreateFolderDto, UpdateFolderDto } from './dto/folder.dto';

export type FolderWithCount = Folder & { _count: { cases: number } };

const folderInclude = { _count: { select: { cases: true } } } as const;

/** Загружает папку с проверкой владельца (иначе — не найдена). */
async function getOwnFolder(userId: string, id: string): Promise<Folder> {
  const folder = await prisma.folder.findUnique({ where: { id } });
  if (folder === null || folder.userId !== userId) {
    throw folderNotFound();
  }
  return folder;
}

export async function createFolder(
  actor: Actor,
  dto: CreateFolderDto,
): Promise<FolderWithCount> {
  const created = await prisma.folder.create({
    data: { name: dto.name, userId: actor.userId },
    include: folderInclude,
  });
  return created as FolderWithCount;
}

export async function listFolders(actor: Actor): Promise<FolderWithCount[]> {
  const folders = await prisma.folder.findMany({
    where: { userId: actor.userId },
    include: folderInclude,
    orderBy: { createdAt: 'asc' },
  });
  return folders as FolderWithCount[];
}

export async function updateFolder(
  actor: Actor,
  id: string,
  dto: UpdateFolderDto,
): Promise<FolderWithCount> {
  await getOwnFolder(actor.userId, id);
  const updated = await prisma.folder.update({
    where: { id },
    data: { ...(dto.name !== undefined ? { name: dto.name } : {}) },
    include: folderInclude,
  });
  return updated as FolderWithCount;
}

export async function deleteFolder(actor: Actor, id: string): Promise<void> {
  await getOwnFolder(actor.userId, id);
  await prisma.folder.delete({ where: { id } }); // folderId дел → SET NULL
}
