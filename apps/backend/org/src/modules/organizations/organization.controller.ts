// Контроллеры organizations-модуля.

import type { Request, Response, NextFunction } from 'express';
import * as orgService from './organization.service';
import {
  createOrganizationSchema,
  joinOrganizationSchema,
  organizationParamsSchema,
} from './dto/organization.dto';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

const wrap =
  (fn: AsyncHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };

/** Общий middleware аутентификации для роутера (используется в routes). */
export const requireAuthHandler = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void => {
  requireAuth(req, res, next);
};

export const create = wrap(async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.sub;
  if (userId === undefined) {
    res.status(401).json({ error: 'Не авторизован' });
    return;
  }
  const dto = createOrganizationSchema.parse(req.body);
  const result = await orgService.createOrganization(userId, dto);
  res.status(201).json(result);
});

export const join = wrap(async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.sub;
  if (userId === undefined) {
    res.status(401).json({ error: 'Не авторизован' });
    return;
  }
  const dto = joinOrganizationSchema.parse(req.body);
  const result = await orgService.joinOrganization(userId, dto);
  res.json(result);
});

export const leave = wrap(async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.sub;
  if (userId === undefined) {
    res.status(401).json({ error: 'Не авторизован' });
    return;
  }
  await orgService.leaveOrganization(userId);
  res.json({ success: true });
});

export const listMembers = wrap(async (req: AuthenticatedRequest, res) => {
  const requesterId = req.user?.sub;
  if (requesterId === undefined) {
    res.status(401).json({ error: 'Не авторизован' });
    return;
  }
  const { id } = organizationParamsSchema.parse(req.params);
  const members = await orgService.listMembers(requesterId, id);
  res.json({ members });
});

export const myOrganization = wrap(async (req: AuthenticatedRequest, res) => {
  const userId = req.user?.sub;
  if (userId === undefined) {
    res.status(401).json({ error: 'Не авторизован' });
    return;
  }
  const org = await orgService.getMyOrganization(userId);
  if (org === null) {
    res.json({ organization: null });
    return;
  }
  res.json({
    organization: {
      id: org.id,
      name: org.name,
      apiKey: org.role === 'ADMIN' ? org.apiKey : undefined,
      role: org.role,
    },
  });
});
