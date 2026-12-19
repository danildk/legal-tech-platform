// Роуты organizations-модуля org-сервиса.
// Внутренний префикс — /organizations (gateway: /api/org/organizations).

import { Router } from 'express';
import * as controller from './organization.controller';

export const organizationsRouter: Router = Router();

// Все роуты требуют JWT (gateway уже проверил токен, здесь — эшелонированная защита)
organizationsRouter.use(controller.requireAuthHandler);

organizationsRouter.post('/', controller.create);
organizationsRouter.post('/join', controller.join);
organizationsRouter.post('/leave', controller.leave);
organizationsRouter.get('/me', controller.myOrganization);
organizationsRouter.get('/:id/members', controller.listMembers);
