// Роуты auth-модуля. Внутренний префикс сервиса — /auth
// (внешний /api/auth приходит через gateway без изменений).

import { Router } from 'express';
import * as controller from './auth.controller';

export const authRouter: Router = Router();

authRouter.post('/register', controller.register);
authRouter.post('/login', controller.login);
authRouter.post('/logout', controller.logout);
authRouter.post('/forgot-password', controller.forgotPassword);
authRouter.post('/reset-password', controller.resetPassword);
authRouter.post('/refresh', controller.refresh);
authRouter.get('/me', controller.me);
authRouter.get('/verify', controller.verify);
