# Сервисы второй команды бэка: case (4003), agreement (4004), scheduler (4005), comm (4006)

Реализация по `docs/BACKEND2-HANDOFF.md` и ТЗ. Фронтенд ходит через gateway
(`http://localhost:4000/api`), префиксы НЕ переписываются: внешний путь =
внутренний путь сервиса (`/api/cases/...` приходит в case-сервис как есть).

**Авторизация:** Bearer access-токен identity (gateway проверяет центрально;
каждый сервис дополнительно верифицирует JWT сам — zero trust, как org).
`userId` берётся из проверенного токена; `orgId`/`role` — **свежие из БД**
(`User.orgId` + `OrganizationMember`), а не из устаревших claims токена —
это закрывает окно после join/leave в течение 15 минут жизни access-токена.

**Контракт ошибок** единый: `{ "error": "текст на русском" }`, коды
400/401/403/404/500. Валидация — Zod, первое сообщение уходит фронту как есть.

---

## CASE SERVICE (порт 4003) — FR-CASE-01..04

### Права доступа (FR-CASE-02)

| Действие | Кто может |
|---|---|
| Просмотр personal-дела | только владелец |
| Просмотр corporate-дела | владелец + все члены организации (orgId) |
| Список дел | свои дела + corporate-дела своей организации |
| Создание personal-дела | любой пользователь (в т.ч. в орге) |
| Создание corporate-дела | только в контексте организации (иначе 400 «Корпоративное дело можно завести только в контексте организации») |
| Изменение (title/status/notes/folderId), удаление, удаление файлов | владелец ИЛИ админ той же организации (403 «Изменять дело может только владелец или администратор организации») |
| Загрузка файлов | все, кто видит дело (владелец + члены орги) |
| Тип дела и orgId после создания не меняются | (смена типа ломает права) |

### Эндпоинты

| Метод | Путь | Описание |
|---|---|---|
| POST | `/api/cases` | `{title, type: 'personal'\|'corporate', status?, notes?, folderId?}` → `201 {case}` |
| GET | `/api/cases` | `?type=&status=&folderId=&q=&limit=&offset=` → `{cases, total}` (у каждой карточки `_count: {documents, agreements, tasks}`) |
| GET | `/api/cases/:id` | `{case}` |
| PATCH | `/api/cases/:id` | частичное обновление (title, status, notes, folderId) → `{case}` |
| PATCH | `/api/cases/:id/notes` | `{notes}` — автосохранение (FR-CASE-03, debounce на фронте) → `{case}` |
| PATCH | `/api/cases/:id/status` | `{status}` — смена статуса + событие `case_status_changed` → `{case}` |
| DELETE | `/api/cases/:id` | удаление (если есть соглашения — 400 «Нельзя удалить дело: к нему привязаны соглашения…») |

Статусы: `new`, `in_progress`, `paused`, `completed`.

### Папки

| Метод | Путь | Описание |
|---|---|---|
| POST | `/api/cases/folders` | `{name}` → `201 {folder}` |
| GET | `/api/cases/folders` | `{folders}` (с `_count.cases`) |
| PATCH | `/api/cases/folders/:id` | переименовать |
| DELETE | `/api/cases/folders/:id` | удалить папку (дела сохраняются, folderId → null) |

### Документы (FR-CASE-04)

| Метод | Путь | Описание |
|---|---|---|
| POST | `/api/cases/:id/documents` | **multipart/form-data**, поле формы `file` (1–10 файлов, до 10 МБ) → `201 {documents}` |
| GET | `/api/cases/:id/documents` | `{documents}` |
| GET | `/api/cases/:id/documents/:documentId` | скачивание (Content-Disposition: attachment, UTF-8 имя) |
| DELETE | `/api/cases/:id/documents/:documentId` | удалить (владелец дела/админ) |

Хранение локальное: `uploads/{caseId}/{documentId}{ext}` (имя детерминированное,
безопасное расширение). В docker-compose каталог монтируется в volume
`case_uploads` — файлы переживают пересоздание контейнера. При удалении дела
его каталог снимается с диска.

### События RabbitMQ (exchange `case_events`, direct, durable)

| Routing key | Payload |
|---|---|
| `case_created` | `{id, title, type, userId, orgId, createdAt}` |
| `case_status_changed` | `{id, title, type, userId, orgId, oldStatus, newStatus, changedBy, changedAt}` |

---

## AGREEMENT SERVICE (порт 4004) — FR 4.1–4.3

### RBAC (FR 4.2)

| Роль | Список/просмотр | Изменение/удаление |
|---|---|---|
| Админ организации | все соглашения своей организации + свои | все соглашения организации |
| Сотрудник (MEMBER) | только созданные им | только созданные им |
| Личный кабинет (без орги) | только свои | только свои |

Связываемое `caseId` должно быть существующим и **доступным для просмотра**
делом (иначе 404 «Дело не найдено»).

### Эндпоинты

| Метод | Путь | Описание |
|---|---|---|
| POST | `/api/agreements` | `{number, caseId, clientName, clientDetails?, subject, startDate, endDate?, status?}` → `201 {agreement}` (вложен `case: {id, title}`) |
| GET | `/api/agreements` | `?status=&caseId=&q=&limit=&offset=` (q ищет по number/clientName/subject) → `{agreements, total}` |
| GET | `/api/agreements/:id` | `{agreement}` |
| PATCH | `/api/agreements/:id` | частичное обновление → `{agreement}`; каждое реально изменившееся поле пишется в аудит + событие `agreement_updated` |
| DELETE | `/api/agreements/:id` | `{success}` |
| GET | `/api/agreements/:id/audit` | `{audits}` — история изменений, хронологически (asc) |

Статусы: `active`, `expired`. Даты — ISO 8601 (`2026-12-01` тоже принимается);
`endDate` не может быть раньше `startDate` (400).

### Аудит (FR 4.3)

Таблица `AgreementAudit`: одна запись на каждое изменившееся поле
(`{agreementId, field, oldValue, newValue, userId, timestamp}`). Запись и
обновление выполняются в одной транзакции. PATCH тем же значением не пишет
аудит. Доступ к аудиту — по тем же правилам RBAC, что и к соглашению.

### События (exchange `agreement_events`, direct, durable)

| Routing key | Payload |
|---|---|
| `agreement_updated` | `{id, number, userId, orgId, changedFields, changedBy, changedAt}` |

---

## SCHEDULER SERVICE (порт 4005) — FR 3.1–3.3

Задачи личные: видит/меняет/удаляет только владелец (userId).

### Эндпоинты

| Метод | Путь | Описание |
|---|---|---|
| POST | `/api/tasks` | `{title, description?, dueDate?, caseId?}` → `201 {task}` (caseId — доступное дело) |
| GET | `/api/tasks` | `?status=active\|completed&caseId=&q=&limit=&offset=` → `{tasks, total}` (незавершённые сверху, ближайшие дедлайны первыми) |
| GET | `/api/tasks/:id` | `{task}` |
| PATCH | `/api/tasks/:id` | `{title?, description?, dueDate?, caseId?, isCompleted?}` → `{task}` |
| DELETE | `/api/tasks/:id` | `{success}` |

### Cron-воркер (FR 3.3)

Каждую минуту ищет незавершённые задачи с `dueDate` в ближайший час, у которых
ещё не было напоминания (`reminderSentAt IS NULL` — защита от дублей), публикует
`task_reminder` и помечает отправку. **Перенос dueDate сбрасывает метку** —
пользователь получит напоминание о новом сроке.

### События

| Направление | Exchange | Routing key | Payload |
|---|---|---|---|
| publish | `scheduler_events` | `task_reminder` | `{taskId, userId, title, dueDate}` |
| consume | `case_events` | `case_created` | автоматически создаёт задачу владельцу дела «Ознакомиться с делом «…»» (идемпотентно) |

---

## COMM SERVICE (порт 4006) — FR 6.1, 6.2

Сообщения — только между сотрудниками **одной** организации (проверка по
`User.orgId` обеих сторон). Личный кабинет без организации писать не может
(400 «Внутренние сообщения доступны только в контексте организации»).

### Эндпоинты

| Метод | Путь | Описание |
|---|---|---|
| POST | `/api/messages` | `{toUserId, subject, body}` → `201 {message}`; получателю сразу создаётся Notification `message_received` |
| GET | `/api/messages` | `?folder=inbox\|sent&unreadOnly=true&limit=&offset=` → `{messages, total}` (вложены `fromUser`/`toUser`: id, email, fullName) |
| GET | `/api/messages/unread-count` | `{unreadCount}` — для бейджа |
| GET | `/api/messages/:id` | `{message}`; получателю при чтении ставится `isRead: true` |
| PATCH | `/api/messages/:id/read` | `{isRead}` — явная отметка |
| DELETE | `/api/messages/:id` | мягкое удаление «у себя»; после удаления обеими сторонами запись удаляется физически |
| GET | `/api/messages/notifications` | `?unreadOnly=true&limit=&offset=` → `{notifications, total}` |
| PATCH | `/api/messages/notifications/read-all` | отметить все прочитанными |
| PATCH | `/api/messages/notifications/:id/read` | отметить одно |

> Уведомления живут под `/api/messages/notifications`, потому что gateway
> проксирует на comm только префикс `/api/messages/*` (сам gateway по
> договорённости с командой 1 не меняется).

### Потребители RabbitMQ (durable-очереди `<сервис>.<exchange>.<назначение>`)

| Exchange | Routing key | Действие |
|---|---|---|
| `auth_events` | `password_reset_requested` | email-заглушка: структурированный лог со ссылкой `resetLink` |
| `auth_events` | `password_changed` | лог |
| `scheduler_events` | `task_reminder` | Notification `task_reminder` (заголовок, срок, metadata) |
| `case_events` | `case_status_changed` | Notification `case_status_changed` владельцу дела |
| `agreement_events` | `agreement_updated` | Notification `agreement_updated` автору записи |

Публикация: `comm_events.message_sent` `{id, fromUserId, toUserId, subject, createdAt}`.

Подписки устойчивы к недоступности брокера: переподключение каждые 5 секунд,
битые/ядовитые сообщения не зацикливают очередь (первая ошибка — requeue,
повторная — ack с логом).

---

## Модель БД (добавлено в packages/db/prisma/schema.prisma)

`Case`, `Document`, `Folder`, `Agreement`, `AgreementAudit`, `Task`,
`Message`, `Notification` — по ТЗ, плюс:

- `Task.reminderSentAt` — метка отправленного напоминания (дедупликация cron-воркера);
- `Case.folder` — обратная сторона связи `Folder.cases` (в ТЗ её не хватало, Prisma не валидирует схему без неё);
- индексы по всем FK и полям листовых выборок (`userId`, `orgId`, `caseId`, `toUserId`, `dueDate` и т.п.);
- связи к User/Organization — плоские строковые FK без Prisma-отношений (не меняем модели первой команды, HANDOFF §1).

Миграция: `packages/db/prisma/migrations/20261219074452_case_agreement_scheduler_comm_init/`
(применяется существующим one-shot сервисом `migrate` через `prisma migrate deploy`).
Проверено на чистой БД: init → token_version → case_agreement_scheduler_comm_init.

Каскады: `Document` → Case (Cascade, файлы на диске снимает сервис), `AgreementAudit`
→ Agreement (Cascade), `Task.caseId`/`Case.folderId` → SetNull, `Agreement.caseId`
→ Restrict (удаление дела с соглашениями блокируется с понятной ошибкой 400).

## Docker

`apps/backend/docker-compose.yml`: добавлены сервисы `case`, `agreement`,
`scheduler`, `comm` (по образцу org; depends_on: postgres + rabbitmq + migrate),
volume `case_uploads`, gateway дописан depends_on на новые сервисы (только
порядок старта, его код не тронут). Dockerfile'ы identity/org/gateway
дополнены 4 строками COPY + сборкой новых workspace'ов; созданы 4 новых
Dockerfile по образцу org. Общий one-shot `migrate` применяет все миграции.

## Принятые решения (MVP)

1. **Свежие orgId/role из БД** в каждом запросе — эшелонированная защита от устаревших claims access-токена (после leave токен ещё 15 минут несёт старую организацию).
2. **Файлы**: поле формы `file`, до 10 файлов × 10 МБ за запрос (env `MAX_FILE_SIZE_MB`, `UPLOADS_DIR`). Отдача всегда с `Content-Disposition: attachment` — защита от XSS через svg/html. Загрузка доступна всем, кто видит дело; удаление — владелец/админ.
3. **Удаление дела** блокируется, если на него ссылается хотя бы одно соглашение (FK Restrict) — данные реестра не теряются молча.
4. **PATCH без изменений** (значение совпало) не пишет аудит и не публикует событие.
5. **`caseId` в Task опционален**: удаление дела не удаляет задачи (SetNull), перенос `dueDate` повторно включает напоминание.
6. **Email-отправка** — заглушка (структурированный лог), точка замены — `comm/src/utils/email.ts`.

## Проверено

- TypeScript strict (`tsc --noEmit`) — 0 ошибок во всех 4 сервисах; сборка `tsc` проходит.
- `prisma migrate deploy` на чистой БД — все миграции применяются.
- Smoke-тест на реальной PostgreSQL: **117/117 проверок** — RBAC всех веток (personal/corporate/403/404), CRUD всех сущностей, аудит (включая отсутствие записей при неизменившемся значении), загрузка/скачивание/удаление файлов, cron-воркер (reminderSentAt ставится, сбрасывается при переносе), папки (включая SetNull при удалении), сообщения (RBAC организации, непрочитанные, мягкое удаление двумя сторонами → физическое), уведомления, контракт ошибок `{error}` на русском.
- RabbitMQ в песочнице недоступен — publish-пути проверены на устойчивость (бизнес-логика не падает, ретраи в фоне), подписки реализованы с авто-переподключением; полные end-to-end сценарии брокера — при запуске через docker-compose.
