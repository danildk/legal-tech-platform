// Роуты cases-модуля. Внешний префикс — /api/cases (gateway проксирует
// без rewrite: запрос приходит как есть, см. HANDOFF §2).
// Порядок важен: фиксированные сегменты (/notes, /status) объявлены
// ДО параметрических (/:[id]) и проверяются uuid-схемой.

import { Router } from 'express';
import * as controller from './case.controller';

export const casesRouter: Router = Router();

// Все роуты требуют JWT (gateway уже проверил токен, здесь — zero trust)
casesRouter.use(controller.requireAuthHandler);

// FR-CASE-03: автосохранение заметок (отдельный lightweight-эндпоинт для debounce)
casesRouter.patch('/:id/notes', controller.saveNotes);

// FR-CASE-02: смена статуса (публикует case_status_changed)
casesRouter.patch('/:id/status', controller.changeStatus);

// CRUD дел (FR-CASE-01, FR-CASE-02)
casesRouter.post('/', controller.create);
casesRouter.get('/', controller.list);
casesRouter.get('/:id', controller.get);
casesRouter.patch('/:id', controller.update);
casesRouter.delete('/:id', controller.remove);
