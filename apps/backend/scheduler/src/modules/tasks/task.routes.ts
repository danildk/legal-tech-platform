// Роуты tasks-модуля. Внешний префикс — /api/tasks (gateway без rewrite).

import { Router } from 'express';
import * as controller from './task.controller';

export const tasksRouter: Router = Router();

tasksRouter.use(controller.requireAuthHandler);

tasksRouter.post('/', controller.create);
tasksRouter.get('/', controller.list);
tasksRouter.get('/:id', controller.get);
tasksRouter.patch('/:id', controller.update);
tasksRouter.delete('/:id', controller.remove);
