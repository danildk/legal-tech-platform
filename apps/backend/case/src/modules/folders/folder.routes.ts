// Роуты folders-модуля. Внешний префикс — /api/cases/folders
// (в контексте API дела монтируется в app.ts ПЕРЕД параметрическими
// маршрутами /api/cases/:id).

import { Router } from 'express';
import * as controller from './folder.controller';
import { requireAuth } from '../../middleware/auth.middleware';

export const foldersRouter: Router = Router();

foldersRouter.use(requireAuth);

foldersRouter.post('/', controller.create);
foldersRouter.get('/', controller.list);
foldersRouter.patch('/:id', controller.update);
foldersRouter.delete('/:id', controller.remove);
