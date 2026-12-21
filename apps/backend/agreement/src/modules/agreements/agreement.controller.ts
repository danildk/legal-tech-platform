// Контроллеры agreements-модуля.

import type { Request, Response, NextFunction } from 'express';
import * as agreementService from './agreement.service';
import {
  createAgreementSchema,
  updateAgreementSchema,
  listAgreementsQuerySchema,
  agreementIdParamsSchema,
} from './dto/agreement.dto';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware';
import { loadActor } from '../../utils/actor';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

/** Общий middleware аутентификации для роутера. */
export const requireAuthHandler = requireAuth;

export const create = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const dto = createAgreementSchema.parse(req.body);
  const created = await agreementService.createAgreement(actor, dto);
  res.status(201).json({ agreement: created });
});

export const list = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const query = listAgreementsQuerySchema.parse(req.query);
  const result = await agreementService.listAgreements(actor, query);
  res.json(result);
});

export const get = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = agreementIdParamsSchema.parse(req.params);
  const result = await agreementService.getAgreement(actor, id);
  res.json({ agreement: result });
});

export const update = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = agreementIdParamsSchema.parse(req.params);
  const dto = updateAgreementSchema.parse(req.body);
  const result = await agreementService.updateAgreement(actor, id, dto);
  res.json({ agreement: result });
});

export const remove = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = agreementIdParamsSchema.parse(req.params);
  await agreementService.deleteAgreement(actor, id);
  res.json({ success: true });
});

export const audit = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = agreementIdParamsSchema.parse(req.params);
  const audits = await agreementService.listAudit(actor, id);
  res.json({ audits });
});
