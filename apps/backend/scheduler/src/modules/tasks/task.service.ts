// Бизнес-логика tasks-модуля: задачи пользователя (FR 3.1, FR 3.2).
// Задачи личные: список/изменение — только владелец (userId из токена).

import { prisma } from '@legaltech/db';
import type { Task } from '@prisma/client';
import type { Actor } from '../../utils/actor';
import { getLinkableCase } from '../../utils/case-access';
import { taskNotFound } from '../../utils/http-errors';
import { logger } from '../../utils/logger';
import type { CreateTaskDto, ListTasksQuery, UpdateTaskDto } from './dto/task.dto';

export type TaskWithCase = Task & { case: { id: string; title: string } | null };

const taskInclude = { case: { select: { id: true, title: true } } } as const;

/** Загружает задачу владельца (чужая — «не найдена»). */
async function getOwnTask(userId: string, id: string): Promise<Task> {
  const task = await prisma.task.findUnique({ where: { id } });
  if (task === null || task.userId !== userId) {
    throw taskNotFound();
  }
  return task;
}

export async function createTask(actor: Actor, dto: CreateTaskDto): Promise<TaskWithCase> {
  if (dto.caseId !== undefined && dto.caseId !== null) {
    await getLinkableCase(actor, dto.caseId);
  }
  const created = await prisma.task.create({
    data: {
      title: dto.title,
      description: dto.description ?? null,
      dueDate: dto.dueDate ?? null,
      caseId: dto.caseId ?? null,
      userId: actor.userId,
    },
    include: taskInclude,
  });
  return created as TaskWithCase;
}

export async function listTasks(
  actor: Actor,
  query: ListTasksQuery,
): Promise<{ tasks: TaskWithCase[]; total: number }> {
  const where = {
    userId: actor.userId,
    ...(query.status !== undefined
      ? { isCompleted: query.status === 'completed' }
      : {}),
    ...(query.caseId !== undefined ? { caseId: query.caseId } : {}),
    ...(query.q !== undefined && query.q !== ''
      ? { title: { contains: query.q, mode: 'insensitive' as const } }
      : {}),
  };

  const [tasks, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      include: taskInclude,
      // Незавершённые сверху, ближайшие дедлайны — первыми (nulls last)
      orderBy: [
        { isCompleted: 'asc' },
        { dueDate: { sort: 'asc', nulls: 'last' } },
      ],
      take: query.limit,
      skip: query.offset,
    }),
    prisma.task.count({ where }),
  ]);
  return { tasks: tasks as TaskWithCase[], total };
}

export async function getTask(actor: Actor, id: string): Promise<TaskWithCase> {
  await getOwnTask(actor.userId, id);
  const task = await prisma.task.findUnique({ where: { id }, include: taskInclude });
  return task as TaskWithCase;
}

export async function updateTask(
  actor: Actor,
  id: string,
  dto: UpdateTaskDto,
): Promise<TaskWithCase> {
  await getOwnTask(actor.userId, id);
  if (dto.caseId !== undefined && dto.caseId !== null) {
    await getLinkableCase(actor, dto.caseId);
  }

  const updated = await prisma.task.update({
    where: { id },
    data: {
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate } : {}),
      ...(dto.caseId !== undefined ? { caseId: dto.caseId } : {}),
      ...(dto.isCompleted !== undefined ? { isCompleted: dto.isCompleted } : {}),
      // Перенос дедлайна сбрасывает метку напоминания — воркер напомнит заново
      ...(dto.dueDate !== undefined ? { reminderSentAt: null } : {}),
    },
    include: taskInclude,
  });
  return updated as TaskWithCase;
}

export async function deleteTask(actor: Actor, id: string): Promise<void> {
  await getOwnTask(actor.userId, id);
  await prisma.task.delete({ where: { id } });
  logger.info('Task deleted', { taskId: id, by: actor.userId });
}
