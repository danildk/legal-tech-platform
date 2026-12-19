// Модуль users: профиль текущего пользователя (защищён JWT).

import { Router } from 'express';
import { prisma } from '@legaltech/db';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.middleware';
import { unauthorized } from '../../utils/http-errors';
import type { MemberRole } from '../auth/auth.service';

export const usersRouter: Router = Router();

usersRouter.use(requireAuth);

usersRouter.get('/me', async (req: AuthenticatedRequest, res, next) => {
  try {
    const payload = req.user;
    if (payload === undefined) {
      throw unauthorized();
    }
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        orgId: true,
        createdAt: true,
      },
    });
    if (user === null) {
      throw unauthorized();
    }
    const membership =
      user.orgId !== null
        ? await prisma.organizationMember.findFirst({
            where: { userId: user.id, orgId: user.orgId },
            select: { role: true },
          })
        : null;
    res.json({
      user: { ...user, role: (membership?.role as MemberRole | undefined) ?? null },
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.get('/login-logs', async (req: AuthenticatedRequest, res, next) => {
  try {
    const payload = req.user;
    if (payload === undefined) {
      throw unauthorized();
    }
    const logs = await prisma.loginLog.findMany({
      where: { userId: payload.sub },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        success: true,
        createdAt: true,
      },
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});
