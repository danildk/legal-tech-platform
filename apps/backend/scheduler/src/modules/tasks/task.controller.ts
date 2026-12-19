// Контроллеры tasks-модуля.

import type { Request, Response, NextFunction } from 'express';
import * as taskService from './task.service';
import {
  createTaskSchema,
  updateTaskSchema,
  listTasksQuerySchema,
  taskIdParamsSchema,
} from './dto/task.dto';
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
  const dto = createTaskSchema.parse(req.body);
  const created = await taskService.createTask(actor, dto);
  res.status(201).json({ task: created });
});

export const list = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const query = listTasksQuerySchema.parse(req.query);
  const result = await taskService.listTasks(actor, query);
  res.json(result);
});

export const get = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = taskIdParamsSchema.parse(req.params);
  const task = await taskService.getTask(actor, id);
  res.json({ task });
});

export const update = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = taskIdParamsSchema.parse(req.params);
  const dto = updateTaskSchema.parse(req.body);
  const task = await taskService.updateTask(actor, id, dto);
  res.json({ task });
});

export const remove = wrap(async (req: AuthenticatedRequest, res) => {
  const actor = await loadActor(req.user!);
  const { id } = taskIdParamsSchema.parse(req.params);
  await taskService.deleteTask(actor, id);
  res.json({ success: true });
});
