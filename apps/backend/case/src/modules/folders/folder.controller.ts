// Контроллеры folders-модуля.

import type { Request, Response, NextFunction } from 'express';
import * as folderService from './folder.service';
import {
  createFolderSchema,
  updateFolderSchema,
  folderIdParamsSchema,
} from './dto/folder.dto';
import { loadActor } from '../../utils/actor';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

export const create = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const dto = createFolderSchema.parse(req.body);
  const created = await folderService.createFolder(actor, dto);
  res.status(201).json({ folder: created });
});

export const list = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const folders = await folderService.listFolders(actor);
  res.json({ folders });
});

export const update = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = folderIdParamsSchema.parse(req.params);
  const dto = updateFolderSchema.parse(req.body);
  const updated = await folderService.updateFolder(actor, id, dto);
  res.json({ folder: updated });
});

export const remove = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = folderIdParamsSchema.parse(req.params);
  await folderService.deleteFolder(actor, id);
  res.json({ success: true });
});
