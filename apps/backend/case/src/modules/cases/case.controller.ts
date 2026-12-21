// Контроллеры cases-модуля. Авторство — из проверенного токена (req.user.sub),
// свежие orgId/role — loadActor (БД). Ответы: { case: {...} } / { cases: [...], total }.

import type { Request, Response, NextFunction } from 'express';
import * as caseService from './case.service';
import {
  createCaseSchema,
  updateCaseSchema,
  saveNotesSchema,
  changeStatusSchema,
  listCasesQuerySchema,
  caseIdParamsSchema,
} from './dto/case.dto';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware';
import { loadActor } from '../../utils/actor';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

/** Общий middleware аутентификации для роутера (requireAuth гарантирует req.user). */
export const requireAuthHandler = requireAuth;

export const create = wrap(async (req: AuthenticatedRequest, res) => {
  const user = await loadActor(req.user!);
  const dto = createCaseSchema.parse(req.body);
  const created = await caseService.createCase(user, dto);
  res.status(201).json({ case: created });
});

export const list = wrap(async (req: AuthenticatedRequest, res) => {
  const user = await loadActor(req.user!);
  const query = listCasesQuerySchema.parse(req.query);
  const result = await caseService.listCases(user, query);
  res.json(result);
});

export const get = wrap(async (req: AuthenticatedRequest, res) => {
  const user = await loadActor(req.user!);
  const { id } = caseIdParamsSchema.parse(req.params);
  const result = await caseService.getCase(user, id);
  res.json({ case: result });
});

export const update = wrap(async (req: AuthenticatedRequest, res) => {
  const user = await loadActor(req.user!);
  const { id } = caseIdParamsSchema.parse(req.params);
  const dto = updateCaseSchema.parse(req.body);
  const result = await caseService.updateCase(user, id, dto);
  res.json({ case: result });
});

/** Автосохранение заметок (FR-CASE-03). */
export const saveNotes = wrap(async (req: AuthenticatedRequest, res) => {
  const user = await loadActor(req.user!);
  const { id } = caseIdParamsSchema.parse(req.params);
  const { notes } = saveNotesSchema.parse(req.body);
  const result = await caseService.saveNotes(user, id, notes);
  res.json({ case: result });
});

export const changeStatus = wrap(async (req: AuthenticatedRequest, res) => {
  const user = await loadActor(req.user!);
  const { id } = caseIdParamsSchema.parse(req.params);
  const { status } = changeStatusSchema.parse(req.body);
  const result = await caseService.changeStatus(user, id, status);
  res.json({ case: result });
});

export const remove = wrap(async (req: AuthenticatedRequest, res) => {
  const user = await loadActor(req.user!);
  const { id } = caseIdParamsSchema.parse(req.params);
  await caseService.deleteCase(user, id);
  res.json({ success: true });
});
