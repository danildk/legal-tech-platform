// Роуты agreements-модуля. Внешний префикс — /api/agreements (gateway
// проксирует без rewrite). Порядок: /:id/audit объявлен до /:id-обработчиков
// не требует — все параметры uuid-валидируются, но читаемости ради
// фиксированный сегмент объявлен первым.

import { Router } from 'express';
import * as controller from './agreement.controller';

export const agreementsRouter: Router = Router();

// Все роуты требуют JWT (zero trust: gateway уже проверил, здесь — эшелон)
agreementsRouter.use(controller.requireAuthHandler);

agreementsRouter.post('/', controller.create);
agreementsRouter.get('/', controller.list);

// FR 4.3: история изменений соглашения
agreementsRouter.get('/:id/audit', controller.audit);

agreementsRouter.get('/:id', controller.get);
agreementsRouter.patch('/:id', controller.update);
agreementsRouter.delete('/:id', controller.remove);
