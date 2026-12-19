# LegalTech «Управление юридической практикой» — бэкенд (часть 1)

Микросервисы **identity**, **org** и **gateway** из монорепозитория.
Стек: Node.js 20 + Express + TypeScript (strict, без `any`), PostgreSQL + Prisma, JWT, bcrypt (12 rounds), Zod, RabbitMQ (amqplib), Winston, helmet/cors/express-rate-limit, Docker Compose.

> **Базовый URL для фронтенда: `http://localhost:4000/api`** (gateway — единственная точка входа, фактический порт **4000**). Все примеры ниже используют этот префикс.

## Состав

| Сервис | Порт | Назначение |
|---|---|---|
| **gateway** | 4000 | API Gateway: проксирование, JWT-проверка, rate limiting, логирование |
| **identity** | 4001 | Аутентификация, сессии, восстановление пароля |
| **org** | 4002 | Организации, API-ключи, участники, мультитенантность |
| packages/db | — | Общая Prisma-схема и переиспользуемый клиент `@legaltech/db` |

Сервисы case (4003), agreement (4004), scheduler (4005), comm (4006) делает другая команда — gateway уже настроен их проксировать, поднимите их с этими портами и ничего менять не нужно.

## Быстрый старт (Docker)

```bash
cd apps/backend
cp .env.example .env          # при желании поменяйте secret'ы
docker compose up --build
```

Поднимаются: PostgreSQL 17 (5432), RabbitMQ 3.13 + management UI (5672, http://localhost:15672 — legaltech/legaltech), миграции Prisma (`migrate deploy`), затем identity/org/gateway. Здоровье: `curl http://localhost:4000/health`.

## Запуск без Docker (dev)

Нужны PostgreSQL и RabbitMQ локально.

```bash
npm install                          # корень монорепо (workspaces)
cd packages/db
DATABASE_URL=postgresql://... npx prisma migrate dev   # миграция + генерация клиента
cd ../apps/backend
cp .env.example .env

# в трёх терминалах (или npm run dev:* из корня):
cd identity && npm run dev    # :4001
cd org && npm run dev         # :4002
cd gateway && npm run dev     # :4000
```

## Архитектура

```
Фронтенд → gateway:4000
             ├─ /api/auth/*        → identity:4001 /auth/*
             ├─ /api/users/*       → identity:4001 /users/*
             ├─ /api/org/*         → org:4002      /organizations*
             ├─ /api/cases/*       → case:4003 (другая команда)
             ├─ /api/agreements/*  → agreement:4004 (другая команда)
             ├─ /api/tasks/*       → scheduler:4005 (другая команда)
             └─ /api/messages/*    → comm:4006 (другая команда)
identity/org → PostgreSQL (единая схема, packages/db)
identity     → RabbitMQ exchange 'auth_events' (direct)
```

Ключевые решения:

- **ЕДИНЫЙ ИСТОЧНИК ИСТИНЫ для контекста организации — `User.orgId`.** «Текущая организация» пользователя = значение `User.orgId` (null → личный кабинет). Таблица `OrganizationMember` используется ТОЛЬКО для ролей (ADMIN/MEMBER) и истории членства. Для RBAC в case/agreement-сервисах: авторство и tenancy берите из `User.orgId` / claim `orgId` в access-токене, роль — из `OrganizationMember` (или claim `role`). Зафиксировано и в `packages/db/prisma/schema.prisma` (комментарий над моделью `User`).
- **Единая БД и Prisma-клиент.** Схема в `packages/db`, клиент генерируется в корневой `node_modules/.prisma/client` и раздаётся сервисам через workspace-пакет `@legaltech/db` — identity и org работают с одними и теми же моделями `User`, `Organization`, `OrganizationMember`. `DATABASE_URL` в docker-compose одинаков для обоих сервисов.
- **JWT.** Access — 15 минут, payload `{sub, email, orgId, role, typ:'access'}`. Refresh — 7 дней, `{sub, jti, v, typ:'refresh'}`, выдаётся также в httpOnly cookie `refreshToken` (path=/api/auth). Инвалидация refresh — таблица `RefreshTokenBlacklist` (logout + ротация при каждом refresh) **плюс механизм `User.tokenVersion`**: при сбросе пароля (`reset-password`) версия инкрементируется, и ВСЕ ранее выданные refresh-токены пользователя отклоняются в `/auth/refresh` (сверка claim `v` с `User.tokenVersion` в БД) — не только текущий.
- **Gateway.** Централизованная проверка JWT для всех `/api/*`, кроме публичных (`/api/auth/register|login|forgot-password|reset-password|refresh|verify`). Rate limit: 300 req/мин на IP (настраивается). Каждый запрос логируется Winston'ом (метод, путь, статус, время). Сервисы org/identity дополнительно перепроверяют токен сами (эшелонированная защита).
- **RabbitMQ.** Публикация в durable exchange `auth_events` (direct). Недоступность брокера не роняет бизнес-логику: событие ретраится в фоне и логируется.
- **Безопасность.** Единая ошибка входа «Неверный Email или пароль» (FR-AUTH-04); forgot-password всегда `{success:true}`; bcrypt 12 rounds; токен восстановления — `crypto.randomBytes(32).hex`, 1 час, одноразовый (`isUsed`), новый пароль не может совпадать со старым (`bcrypt.compare` с новым plaintext против старого hash); helmet, CORS с credentials, rate limit на auth — 50/15мин.

## Маппинг путей gateway

| Внешний путь | Внутренний сервис | Внутренний путь |
|---|---|---|
| `/api/auth/login` | identity:4001 | `/auth/login` |
| `/api/users/me` | identity:4001 | `/users/me` |
| `/api/org/organizations` | org:4002 | `/organizations` |
| `/api/org/organizations/join` | org:4002 | `/organizations/join` |
| `/api/cases/…` | case:4003 | `/api/cases/…` (без rewrite) |

Фронт пишет только на внешние пути (`/api/auth/*`, `/api/org/*`) — контракты из ТЗ соблюдены буквально.

## Эндпоинты

### identity (через gateway: `/api/auth/*`)

| Метод | Путь | Токен | Описание |
|---|---|---|---|
| POST | `/api/auth/register` | — | `{email, password, fullName?}` → `201 {userId, email}`; 400 «Email уже зарегистрирован» / «Пароль должен содержать минимум 8 символов, буквы и цифры» / «Некорректный формат Email» |
| POST | `/api/auth/login` | — | `{email, password, orgKey?}` → `{accessToken, refreshToken, user:{id,email,orgId,role}}`; 401 «Неверный Email или пароль»; 403 «Недействительный ключ организации…» |
| POST | `/api/auth/logout` | Bearer | `{refreshToken?}` (или cookie) → `{success:true}`, refresh в blacklist |
| POST | `/api/auth/refresh` | — | `{refreshToken}` → новая пара токенов (ротация) |
| POST | `/api/auth/forgot-password` | — | `{email}` → всегда `{success:true}` |
| POST | `/api/auth/reset-password` | — | `{token, newPassword}` → `{success:true}`; 400 «Ссылка недействительна или устарела» / «Новый пароль не должен совпадать с текущим» / слабый пароль |
| GET | `/api/auth/verify?token=` | — | проверка access-токена |
| GET | `/api/users/me` | Bearer | профиль текущего пользователя |
| GET | `/api/users/login-logs` | Bearer | последние 20 записей LoginLog |

### org (через gateway: `/api/org/*`)

| Метод | Путь | Токен | Описание |
|---|---|---|---|
| POST | `/api/org/organizations` | Bearer | `{name}` → `201 {id, name, apiKey}` (6 hex-символов, уникальность с перегенерацией); создатель становится ADMIN |
| POST | `/api/org/organizations/join` | Bearer | `{apiKey}` → `{orgId, role:'MEMBER'}`; 404 «Организация не найдена»; 400 «Вы уже являетесь участником этой организации» |
| POST | `/api/org/organizations/leave` | Bearer | → `{success:true}`; 400 «Вы не состоите в организации» |
| GET | `/api/org/organizations/:id/members` | Bearer | → `{members:[{userId,email,fullName,role}]}`; 403 «Только администратор может просматривать участников» |
| GET | `/api/org/organizations/me` | Bearer | текущая организация пользователя (apiKey виден только ADMIN) |

## События RabbitMQ (exchange `auth_events`)

| Routing key | Payload |
|---|---|
| `user_registered` | `{userId, email}` |
| `user_login` | `{userId, ipAddress, timestamp, success}` |
| `password_reset_requested` | `{userId, email, resetToken, resetLink}` |
| `password_changed` | `{userId, email, timestamp}` |

## Схема БД (packages/db/prisma/schema.prisma)

`User` (email unique, passwordHash, fullName?, **orgId? — текущий контекст организации, единственный источник истины**, **tokenVersion** — версия токенов, инкремент при reset-password), `PasswordResetToken` (token, userId, expiresAt, isUsed), `LoginLog` (userId, ip, userAgent, success), `Organization` (name, apiKey unique), `OrganizationMember` (userId, orgId, role, unique(userId,orgId)), `RefreshTokenBlacklist` (token, expiresAt). Миграции: `packages/db/prisma/migrations/20261219041952_init/` + `packages/db/prisma/migrations/20261219065000_token_version/`.

## Проверка (выполнено в песочнице)

- TypeScript strict, `tsc --noEmit` — 0 ошибок во всех трёх сервисах.
- E2E через gateway: **62/62 проверки** (было 55/55 до фикса tokenVersion — добавились проверки инвалидации refresh после reset-password) — все ветки success, все тексты ошибок по контрактам, сценарии reset→refresh→401 и logout с устаревшим refresh (скрипт `scripts/e2e-test.sh`).
- RabbitMQ: публикация всех 4 событий проверена через мок AMQP-брокера (реальный протокол 0-9-1, `scripts/mock-amqp-broker.ts`) — payload'ы совпадают с ТЗ.
- Логирование входов: в `LoginLog` фиксируются и успешные, и неуспешные попытки.

## HANDOFF для второй команды бэка

Самодостаточный документ для разработчика case/agreement/scheduler/comm: схема БД и миграции, подключение к gateway, прокидывание `x-user-*`, JWT-middleware, RabbitMQ (publish/subscribe, durable-флаги), env/docker-compose, контракт ошибок, допущения — **[docs/BACKEND2-HANDOFF.md](../../docs/BACKEND2-HANDOFF.md)**.

## Допущения и решения (MVP по ТЗ)

- `GET /members` отдаёт и `fullName: null` для пользователей без имени — по контракту поле строка, но nullable в схеме User.
- «Два контекста» (FR-AUTH-02) реализованы так: личный кабинет — login без `orgKey`; корпоративный — login с `orgKey` (валидация ключа + членство, FR-AUTH-03). Контекст не хранится в токене отдельно — `orgId`/`role` в payload токена обновляются при следующем входе.
- После смены пароля (`reset-password`) все ранее выданные refresh-токены пользователя инвалидируются через `User.tokenVersion` (инкремент + сверка claim `v` в `/auth/refresh`). Access-токены живут максимум 15 минут и истекают сами.
- `leave` удаляет членство ВО ВСЕХ организациях пользователя и сбрасывает `User.orgId` в null. Это осознанное решение MVP (в схеме `User.orgId` один — текущий контекст единственный); «мягкий» leave из конкретной организации можно добавить позже, когда появится UI выбора организаций.
- Gateway требует JWT для `/api/users/*` и всех сервисов кроме публичных auth-эндпоинтов — эндпоинты чужих сервисов защищены тем же правилом. После проверки JWT gateway прокидывает в сервисы заголовки `x-user-id`, `x-user-email`, `x-user-org-id`, `x-user-role` (клиентские одноимённые заголовки затираются).

## Структура

```
apps/backend/
├── docker-compose.yml
├── .env.example
├── identity/          # аутентификация
│   ├── src/
│   │   ├── config/env.ts
│   │   ├── middleware/ (auth, error)
│   │   ├── modules/auth/ (controller, service, routes, dto)
│   │   ├── modules/users/
│   │   ├── utils/ (jwt, password, logger, http-errors, rabbitmq)
│   │   └── app.ts
│   ├── prisma -> используется packages/db (общая схема)
│   ├── Dockerfile
│   └── package.json
├── org/               # организации
│   ├── src/ (config, middleware, modules/organizations, app.ts)
│   ├── Dockerfile
│   └── package.json
└── gateway/           # API Gateway
    ├── src/ (config, middleware (auth, logging), routes/proxy.routes, app.ts)
    ├── Dockerfile
    └── package.json
packages/db/           # @legaltech/db: prisma/schema.prisma + singleton-клиент
docs/                  # BACKEND2-HANDOFF.md — передача второй команде бэка
scripts/               # e2e-test.sh, start-sandbox.sh, pg-sandbox.sh, mock-amqp-broker.ts
```
