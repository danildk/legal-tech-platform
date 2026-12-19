# HANDOFF для второго бэкендера (Case + Agreement + Scheduler + Comm)

**Кому:** разработчик сервисов case (4003), agreement (4004), scheduler (4005), comm (4006).
**От:** backend-команда 1 (identity + org + gateway).
**Дата:** 2026-12-19.

Этот документ самодостаточен: прочитав его, вы сможете встроить свои сервисы в монорепозиторий, не читая весь код. Все фрагменты кода ниже — реальные, скопированы из работающего кода.

**Монорепозиторий:** npm workspaces. Корень — `package.json` с workspaces `packages/db`, `apps/backend/identity`, `apps/backend/org`, `apps/backend/gateway`. Ваша задача — добавить свои workspace'ы рядом.

**Требования:** Node.js ≥ 20, npm ≥ 10. TypeScript strict, без `any`. PostgreSQL 17, Prisma 6, RabbitMQ 3.13 (amqplib).

---

## 1. Где лежит общая схема БД и как её расширять

### Точный путь

```
packages/db/prisma/schema.prisma
```

Это ЕДИНСТВЕННАЯ схема БД проекта. Клиент генерируется в корневой `node_modules/.prisma/client` (см. `generator client.output`) и раздаётся сервисам через workspace-пакет `@legaltech/db`:

```ts
// В любом вашем сервисе:
import { prisma } from '@legaltech/db';
import type { User, Organization, OrganizationMember } from '@legaltech/db';
```

Ваш `package.json` должен подключить зависимость `"@legaltech/db": "*"` (см. `apps/backend/identity/package.json`).

### Существующие модели (НЕ дублировать!)

| Модель | Поля | Назначение |
|---|---|---|
| `User` | id, email, passwordHash, fullName?, **orgId?**, **tokenVersion**, createdAt, updatedAt | Пользователи. **orgId — единственный источник истины о текущей организации** (см. §7) |
| `Organization` | id, name, apiKey (unique, 6 hex), createdAt | Организации |
| `OrganizationMember` | id, userId, orgId, role ('ADMIN'\|'MEMBER'), @@unique([userId, orgId]) | Роли и история членства |
| `PasswordResetToken`, `LoginLog`, `RefreshTokenBlacklist` | — | Внутренние таблицы identity, ваши сервисы их не трогают |

### Как добавить свои модели

1. Дописываете модели в `packages/db/prisma/schema.prisma` (в конец файла, ничего не переименовывая). Пример для case-сервиса:

```prisma
model Case {
  id        String   @id @default(uuid())
  title     String
  orgId     String
  status    String   @default("OPEN") // 'OPEN' | 'IN_PROGRESS' | 'CLOSED'
  createdBy String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}
```

2. Генерируете клиент и создаёте миграцию в СУЩЕСТВУЮЩУЮ БД (не пересоздавая её):

```bash
cd packages/db
export DATABASE_URL=postgresql://legaltech:legaltech@localhost:5432/legaltech
npx prisma migrate dev --name case_init
```

Важно: `prisma migrate dev` в dev-режиме сравнивает с таблицей `_prisma_migrations`. Мои таблицы и миграции (`*_init`, `*_token_version`) уже применены — `migrate dev` создаст НОВУЮ миграцию только для ваших таблиц и не затрёт мои. Если БД пустая (первый запуск) — применятся обе мои миграции, затем ваша.

3. Пересобираете пакет, чтобы сервисы увидели новый клиент:

```bash
npm run generate -w packages/db && npm run build -w packages/db
```

### ⚠️ Запрещено

- **Не создавать отдельную БД.** Весь проект использует одну PostgreSQL-базу `legaltech` (см. `apps/backend/docker-compose.yml`, переменная `DATABASE_URL` у всех сервисов одинаковая). Разделение сервисов — логическое (по таблицам), не физическое.
- **Не дублировать модели User/Organization/OrganizationMember.** Импортируйте из `@legaltech/db`. Если нужна связь — добавьте поле `userId`/`orgId` в вашу модель и JOIN'ьте вручную (Prisma-отношения между вашей моделью и User добавить можно: `user User @relation(fields: [userId], references: [id])` — тогда не забудьте добавить обратное поле `cases Case[]` в User; но проще и безопаснее — плоские FK без Prisma-relation, чтобы не менять мою модель).
- **Не редактировать мои модели и не менять их поля.** Ссылайтесь на них по id.

### Миграции в Docker

В `apps/backend/docker-compose.yml` есть one-shot сервис `migrate`, который выполняет `prisma migrate deploy` при старте. Ваши миграции подхватятся автоматически — просто положите их в `packages/db/prisma/migrations/`. Единственное правило: имя папки миграции обязано начинаться с метки времени (например `20261219065000_case_init`), иначе Prisma применит её в неправильном порядке. Не меняйте уже применённые миграции — только добавляйте новые.

## 2. Как подключиться к gateway (маршрутизация)

### Точный файл

```
apps/backend/gateway/src/routes/proxy.routes.ts
```

Там уже есть готовые прокси для ваших префиксов — **добавлять ничего не нужно**. Фрагмент кода (реальный):

```ts
// --- остальные сервисы (другая команда): путь передаётся как есть -------------
const casesProxy = makeProxy('case', env.CASE_URL, {
  pathFilter: pathPrefix('/api/cases'),
});
const agreementsProxy = makeProxy('agreement', env.AGREEMENT_URL, {
  pathFilter: pathPrefix('/api/agreements'),
});
const tasksProxy = makeProxy('scheduler', env.SCHEDULER_URL, {
  pathFilter: pathPrefix('/api/tasks'),
});
const messagesProxy = makeProxy('comm', env.COMM_URL, {
  pathFilter: pathPrefix('/api/messages'),
});
```

Вам нужно только:
1. Поднять ваш сервис на порту из контракта — **4003 (case), 4004 (agreement), 4005 (scheduler), 4006 (comm)**.
2. В docker-compose задать `CASE_URL: http://case:4003` (и т.д.) — переменные уже объявлены в `env.ts` gateway и в docker-compose с дефолтами `http://localhost:400X`. Префикс **НЕ переписывается** (pathRewrite нет): запрос `GET /api/cases/123` придёт на ваш сервис как `GET /api/cases/123`. Ваши роуты внутри сервиса должны начинаться с `/api/cases` (или используйте `app.use('/api/cases', router)`).

### Занятые и свободные порты

| Порт | Сервис |
|---|---|
| 4000 | gateway (занят, фронт ходит сюда: `http://localhost:4000/api`) |
| 4001 | identity (занят) |
| 4002 | org (занят) |
| 4003 | case (ваш) |
| 4004 | agreement (ваш) |
| 4005 | scheduler (ваш) |
| 4006 | comm (ваш) |
| 5432 | PostgreSQL (Docker) |
| 5672/15672 | RabbitMQ / management UI |

### Как gateway прокидывает userId в сервисы

После JWT-проверки gateway **добавляет заголовки** к проксируемому запросу (код `attachUserHeaders` в `proxy.routes.ts`):

```
x-user-id:    <userId>          // всегда, если пользователь авторизован
x-user-email: <email>
x-user-org-id: <orgId>          // только если orgId !== null
x-user-role:  'ADMIN' | 'MEMBER' // только если role !== null
```

Одноимённые заголовки, присланные клиентом, **затираются** — подделать авторство через gateway нельзя. В ваших сервисах авторство берите так:

```ts
// Рекомендация: предпочитайте заголовки x-user-* (заполняются gateway'ем).
// Bearer-токен тоже проксируется — верифицируйте его сами (см. §3), если
// нужны orgId/role из claims либо вы хотите эшелонированную защиту.
const userId = req.headers['x-user-id'];
```

Поскольку gateway уже проверил JWT централизованно, для MVP достаточно читать `x-user-id`. Но сервисы identity и org дополнительно верифицируют токен сами (zero trust) — рекомендую так же: см. §3.

## 3. Как проверять токен внутри сервисов

Готовый middleware — скопируйте к себе (взят из `apps/backend/org/src/middleware/auth.middleware.ts`, он же используется в identity):

```ts
// src/middleware/auth.middleware.ts
import type { Request, Response, NextFunction } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env';
import { unauthorized } from '../utils/http-errors';

export interface TokenPayload {
  sub: string; // userId
  email: string;
  orgId: string | null;
  role: 'ADMIN' | 'MEMBER' | null;
}

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

export function verifyAccess(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (typeof decoded === 'string') return null;
    const payload = decoded as JwtPayload & Partial<TokenPayload>;
    if (typeof payload.sub !== 'string') return null;
    return {
      sub: payload.sub,
      email: payload.email ?? '',
      orgId: payload.orgId ?? null,
      role: payload.role ?? null,
    };
  } catch {
    return null;
  }
}

export function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  if (header === undefined || !header.startsWith('Bearer ')) {
    next(unauthorized());
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAccess(token);
  if (payload === null) {
    next(unauthorized());
    return;
  }
  req.user = payload;
  next();
}
```

Секрет: переменная окружения **`JWT_ACCESS_SECRET`** — должна совпадать с identity/gateway/org (значение по умолчанию в `apps/backend/.env.example`: `dev-access-secret-change-me`; в docker-compose пробрасывается из корневого `.env` через `${JWT_ACCESS_SECRET:-dev-access-secret-change-me}`).

Формат access-токена (payload): `{sub: userId, email, orgId, role, typ: 'access'}`, TTL 15 минут.

## 4. RabbitMQ: что публиковать и на что подписываться

### Что уже публикует identity (exchange `auth_events`)

- Exchange: **`auth_events`**, тип `direct`, **durable: true**.
- Публикация: `{persistent: true, contentType: 'application/json'}`.

Подписывайтесь (особенно comm-сервису — для email-уведомлений о восстановлении пароля):

| Routing key | Payload |
|---|---|
| `user_registered` | `{userId, email}` |
| `user_login` | `{userId, ipAddress, timestamp, success}` |
| `password_reset_requested` | `{userId, email, resetToken, resetLink}` — comm-сервис отправляет письмо со ссылкой `resetLink` |
| `password_changed` | `{userId, email, timestamp}` |

### Что публикуете вы

Создаёте свои exchange'ы по образцу (имена и durable-флаги — как у меня, чтобы не было рассинхрона):

| Сервис | Exchange | Routing keys |
|---|---|---|
| case | `case_events` (direct, durable: true) | `case_created`, `case_status_changed` |
| scheduler | `scheduler_events` (direct, durable: true) | `task_reminder` |
| agreement | `agreement_events` (direct, durable: true) | `agreement_updated` |
| comm | `comm_events` (direct, durable: true) | `message_sent` |

### Пример publish/subscribe (amqplib)

Публикация (совместимо с моим кодом в `identity/src/utils/rabbitmq.ts`):

```ts
import amqp, { type ChannelModel, type Channel } from 'amqplib';

const EXCHANGE = 'case_events';

let conn: ChannelModel | null = null;
let ch: Channel | null = null;

async function ensureChannel(): Promise<Channel> {
  if (ch !== null) return ch;
  conn = await amqp.connect(process.env.RABBITMQ_URL!);
  const channel = await conn.createChannel();
  // durable: true — тот же флаг, что у auth_events
  await channel.assertExchange(EXCHANGE, 'direct', { durable: true });
  ch = channel;
  return channel;
}

export async function publishCaseEvent(
  routingKey: 'case_created' | 'case_status_changed',
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    const channel = await ensureChannel();
    channel.publish(
      EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(payload)),
      { persistent: true, contentType: 'application/json' },
    );
  } catch {
    // Не ронять бизнес-логику: лог + фоновой ретрай (см. мой rabbitmq.ts)
  }
}
```

Подписка (пример для comm-сервиса на `auth_events.password_reset_requested`):

```ts
import amqp from 'amqplib';

async function subscribeAuthEvents(): Promise<void> {
  const conn = await amqp.connect(process.env.RABBITMQ_URL!);
  const ch = await conn.createChannel();
  await ch.assertExchange('auth_events', 'direct', { durable: true });
  // durable: true — очередь переживёт рестарт брокера
  const q = await ch.assertQueue('comm.auth_events.password_reset', { durable: true });
  ch.bindQueue(q.queue, 'auth_events', 'password_reset_requested');
  ch.bindQueue(q.queue, 'auth_events', 'password_changed');
  ch.prefetch(10);
  ch.consume(q.queue, (msg) => {
    if (msg === null) return;
    const payload = JSON.parse(msg.content.toString());
    // ... отправка письма ...
    ch.ack(msg);
  });
}
```

Имя очереди формата `<сервис>.<exchange>.<назначение>` (например `comm.auth_events.password_reset`) — уникально и самоописываемо, чтобы несколько команд не пересекались на одном broker'е.

### Совместимость с мок-брокером

Для локальных тестов в песочнице (без RabbitMQ) у меня есть `scripts/mock-amqp-broker.ts` — минимальный AMQP 0-9-1 сервер на net-сокете, который ловит `exchange.declare` + `basic.publish` и пишет события в JSONL. Он поддерживает publish-сценарий. Для подписки (`basic.consume`) он НЕ предназначен — подписывайтесь на реальном RabbitMQ 3.13 из docker-compose. publish-код выше совместим с обоими.

## 5. Env-переменные и docker-compose

### Уже есть в apps/backend/.env.example

```
DATABASE_URL=postgresql://legaltech:legaltech@localhost:5432/legaltech
JWT_ACCESS_SECRET=dev-access-secret-change-me
JWT_REFRESH_SECRET=dev-refresh-secret-change-me
RABBITMQ_URL=amqp://legaltech:legaltech@localhost:5672
APP_URL=http://localhost:4000
```

Для ваших сервисов добавьте в `.env.example` (и в свой `.env`):

```
# --- case (порт 4003) ---
# PORT=4003
# --- agreement (порт 4004) ---
# PORT=4004
# --- scheduler (порт 4005) ---
# PORT=4005
# --- comm (порт 4006) ---
# PORT=4006
```

(Номер порта каждый сервис берёт из своей переменной `PORT`; дефолты в `src/config/env.ts` каждого сервиса: identity — 4001, org — 4002, gateway — 4000. Свои дефолты пропишите так же — см. `apps/backend/org/src/config/env.ts`.)

### Как добавить сервис в docker-compose.yml

По образцу org (фрагмент `apps/backend/docker-compose.yml`):

```yaml
  case:
    build:
      context: ../..
      dockerfile: apps/backend/case/Dockerfile
    container_name: legaltech-case
    environment:
      NODE_ENV: production
      PORT: 4003
      DATABASE_URL: postgresql://legaltech:legaltech@postgres:5432/legaltech
      JWT_ACCESS_SECRET: ${JWT_ACCESS_SECRET:-dev-access-secret-change-me}
      RABBITMQ_URL: amqp://legaltech:legaltech@rabbitmq:5672
    ports:
      - "4003:4003"
    depends_on:
      postgres:
        condition: service_healthy
      rabbitmq:
        condition: service_healthy
      migrate:
        condition: service_completed_successfully
    restart: unless-stopped
```

Миграции не конфликтуют: one-shot сервис `migrate` гоняет `prisma migrate deploy` по ВСЕМУ каталогу `packages/db/prisma/migrations` (мои + ваши вперемешку, в порядке меток времени). Не создавайте отдельный migrate-сервис для своих сервисов — просто кладите миграции в общий каталог с корректной меткой времени. `migrate deploy` идемпотентен: уже применённые пропускаются.

### Dockerfile

Скопируйте `apps/backend/org/Dockerfile` целиком и замените в runtime-части `apps/backend/org` на `apps/backend/case` (2 места: COPY dist и WORKDIR). Сборка у нас общая: контекст `../..` (корень монорепо), сначала копируются ВСЕ package.json workspace'ов → npm install → копируются исходники → prisma generate + tsc для всех. Если добавите новый workspace — **добавьте его package.json в блок COPY в каждом Dockerfile** (моих трёх достаточно для ваших сервисов, пока ваши не в workspaces корневого package.json; когда добавите — допишите 4 строки COPY и одну строку build).

## 6. Контракт ошибок и формат ответа

Все сервисы отвечают в едином стиле (фронт завязывает на это единый обработчик):

**Успех:** `200/201` + JSON-тело конкретного эндпоинта.
**Ошибка:** статус + тело `{ "error": "текст" }`.

| Код | Когда |
|---|---|
| 400 | Некорректные данные (валидация Zod, нарушение бизнес-правил) |
| 401 | Нет/просрочен Bearer-токен: `{"error":"Не авторизован"}` |
| 403 | Нет прав (например, не ADMIN): текст конкретизирует причину |
| 404 | Ресурс не найден |
| 500 | Необработанная ошибка: `{"error":"Внутренняя ошибка сервера"}` |

Не возвращайте `message`/`details`/`stack` — только `error`. Валидацию запросов делайте Zod'ом (сообщения валидации — на русском, они идут фронту как есть: `res.status(400).json({ error: first.message })`), ошибки БД не светите наружу. Централизованный обработчик — скопируйте `apps/backend/identity/src/middleware/error.middleware.ts` (ZodError → 400 с первым сообщением; Prisma P2002 → 400; HttpError → его код и текст; прочее → 500 «Внутренняя ошибка сервера»).

## 7. Что уже НЕ работает / допущения, которые вы должны учесть

1. **`fullName` может быть `null`.** Поле опционально при регистрации; в списках участников и профилях приходит `fullName: null`. Не предполагайте строку.
2. **`leave` удаляет членство во ВСЕХ организациях** пользователя и сбрасывает `User.orgId` в null. Это осознанное решение MVP — да, так и должно быть. Причина: `User.orgId` один (текущий контекст единственный), «мягкий» leave из конкретной организации не реализован. Когда появится UI выбора организаций — можно уточнить семантику.
3. **`User.orgId` — единственный источник истины о текущей организации.** `OrganizationMember` — только роли и история. Не выводите «текущую организацию» из `OrganizationMember.findFirst` (как это делает `GET /organizations/me` для удобства MVP) — берите `User.orgId` или claim `orgId` из access-токена. RBAC в case/agreement: tenancy из `User.orgId`/claim `orgId`, роль — из `OrganizationMember` (по паре userId+orgId) или claim `role`.
4. **`role` в токене может быть `null`** (личный кабинет, без организации). Проверяйте `orgId !== null` перед RBAC-проверками.
5. **Два контекста авторизации (FR-AUTH-02):** login без `orgKey` → личный кабинет (`orgId: null` в токене); login с `orgKey` → корпоративный (`orgId` + `role` в токене). Если вашему сервису нужен org-контекст, а в токене `orgId: null` — возвращайте 400 с понятным текстом (например «Не выбрана организация»), не 500.
6. **Rate limit на auth-эндпоинтах identity: 50 запросов/15 мин на IP.** Ваши сервисы этот лимит не наследуют (gateway-лимит общий 300/мин на IP на все `/api/*`), но если делаете свои auth-подобные потоки — ставьте аналогичный.
7. **Access-токен живёт 15 минут, refresh — 7 дней.** Фронт сам делает `/api/auth/refresh`. Для долгоживущих фоновых задач (scheduler) не храните access-токены — перед запуском задач берите данные из БД по `userId`/`orgId`.
8. **В БД нет onDelete-каскадов на OrganizationMember** (`ON DELETE RESTRICT`): удалять организации с участниками нельзя — сначала выведите всех. Учитывайте при проектировании удаления.
9. **`prisma migrate dev` в пустой БД применит и мои миграции** — это нормально и безопасно (init + token_version).
10. **Мок-брокер не поддерживает basic.consume** — только publish. Локальную разработку подписок ведите на реальном RabbitMQ из docker-compose.
11. **`GET /api/org/organizations/me` для MEMBER не возвращает `apiKey`** (только ADMIN видит ключ).
12. **Email-сервиса нет** — письма не отправляются, `password_reset_requested` публикуется в RabbitMQ (comm-сервис должен подписаться и отправлять). Токен восстановления живёт 1 час, одноразовый.
