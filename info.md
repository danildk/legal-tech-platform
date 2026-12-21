
## 1. Назначение

Монорепозиторий системы управления юридической практикой. Включает веб- и мобильное приложения, API Gateway и микросервисы. Клиентские приложения обращаются к бэкенду через Gateway.

## 2. Требования

- Node.js 20 или новее.
- npm 10 или новее.
- Docker и Docker Compose для запуска всего бэкенда.
- Для мобильной разработки: Expo Go или Android/iOS-эмулятор.

Основной стек: TypeScript, React, React Native/Expo, Express, PostgreSQL 17, Prisma 6, RabbitMQ 3.13, Zod.

## 3. Структура

| Путь | Назначение |
|---|---|
| `apps/backend/gateway` | API Gateway, JWT-проверка, проксирование, rate limiting, логирование |
| `apps/backend/identity` | Регистрация, вход, токены, восстановление пароля, профиль |
| `apps/backend/org` | Организации, участники, роли, API-ключи |
| `apps/backend/case` | Дела, папки, документы |
| `apps/backend/agreement` | Соглашения и аудит изменений |
| `apps/backend/scheduler` | Задачи, напоминания, cron-воркер |
| `apps/backend/comm` | Внутренние сообщения, уведомления, обработчики событий |
| `apps/backend/migrate` | Одноразовое применение миграций Prisma при запуске Docker Compose |
| `apps/web` | Веб-приложение на React/Vite |
| `apps/mobile` | Мобильное приложение на React Native/Expo |
| `packages/db` | Общая схема Prisma и клиент PostgreSQL |
| `packages/shared` | Общие типы, схемы валидации, API-утилиты |
| `docs` | Исходные документы по бэкенду; этот файл сводит их содержание |

## 4. Запуск

### 4.1. Полный бэкенд через Docker

Из корня репозитория в PowerShell:

```powershell
npm install
Set-Location apps\backend
Copy-Item .env.example .env
docker compose up --build
```

`.env` использует тестовые секреты. Для развёртывания вне локальной разработки замените секреты на случайные значения.

Проверка Gateway:

```text
http://localhost:4000/health
```

RabbitMQ Management UI:

```text
http://localhost:15672
```

Локальные учётные данные RabbitMQ: `legaltech` / `legaltech`.

Остановка контейнеров без удаления данных:

```powershell
docker compose down
```

Не используйте `docker compose down -v`, если требуется сохранить данные PostgreSQL и загруженные файлы.

### 4.2. Веб-приложение

Из корня репозитория выполните команды по порядку:

```powershell
npm install
npm run typecheck:shared
npm run typecheck:web
npm run typecheck:mobile
npm run dev:web
```

`npm install` устанавливает зависимости всех workspace-пакетов, включая веб, мобильное приложение и shared. Команды `typecheck` проверяют TypeScript; последняя запускает веб-приложение. Адрес разработки: `http://localhost:5173`.

Для работы запросов нужен запущенный API на `http://localhost:4000/api`: запустите бэкенд через Docker Compose или отдельно mock API (`node scripts/mock-api.mjs` из корня). Не запускайте mock API одновременно с бэкендом: оба используют порт 4000.

При необходимости задайте API URL в `apps/web/.env.local`:

```dotenv
VITE_API_URL=http://localhost:4000/api
```

Демо-учётные данные: `demo@example.com` / `Demo2026` / ключ организации `DEMO24`.

#### Критический путь: создать дело

1. Запустите API через Docker Compose (раздел 4.1) или mock API командой `node scripts/mock-api.mjs`, затем запустите веб-приложение и откройте `http://localhost:5173`.
2. На экране входа выберите «Корпоративный кабинет» и войдите с демо-учётными данными и ключом `DEMO24`. После входа откроется «Обзор».
3. Перейдите в «Дела», нажмите «Создать дело», укажите наименование и выберите тип дела, затем нажмите «Создать дело».
4. Убедитесь, что появилось подтверждение создания, открылась карточка нового дела, а дело отображается в реестре.

В текущей веб-форме обязательны наименование и тип; поле клиента не предусмотрено. Тест в `tests.json` дополнительно ожидает присвоение уникального номера, однако в текущей модели `Case` отдельного поля номера нет: фактический идентификатор дела — UUID.

### 4.3. Мобильное приложение

До запуска настройте `expo.extra.apiUrl` в `apps/mobile/app.json`. По умолчанию используется `http://localhost:4000/api`.

Из корня репозитория:

```powershell
npm run start -w apps/mobile
```

- Android-эмулятор: используйте `http://10.0.2.2:4000/api`.
- Физическое устройство: укажите IP компьютера в локальной сети и запустите Expo с `--tunnel`, если требуется.
- Отсканируйте QR-код приложением Expo Go.

### 4.4. Проверки и сборки

Из корня репозитория:

```powershell
npm run build
npm run build:web
npm run typecheck:web
npm run typecheck:shared
npm run typecheck:mobile
```

`npm run build` собирает пакет БД и все семь backend-workspace'ов. Скрипты typecheck для backend-сервисов определены в их отдельных `package.json`.

## 5. Сервисы и порты

| Порт | Сервис | Назначение |
|---:|---|---|
| 4000 | Gateway | Единственная точка входа для клиентов |
| 4001 | Identity | Аутентификация и пользователи |
| 4002 | Org | Организации и участники |
| 4003 | Case | Дела и документы |
| 4004 | Agreement | Соглашения |
| 4005 | Scheduler | Задачи и напоминания |
| 4006 | Comm | Сообщения и уведомления |
| 5432 внутри Docker | PostgreSQL | Общая БД `legaltech` |
| 5433 на хосте | PostgreSQL | Опубликованный Docker Compose порт; отображается на контейнерный `5432` |
| 5672 | RabbitMQ | AMQP |
| 15672 | RabbitMQ Management | Веб-интерфейс управления |

Базовый URL API: `http://localhost:4000/api`.

Gateway проксирует пути без переписывания префикса:

| Внешний путь | Сервис |
|---|---|
| `/api/auth/*`, `/api/users/*` | Identity |
| `/api/org/*` | Org |
| `/api/cases/*` | Case |
| `/api/agreements/*` | Agreement |
| `/api/tasks/*` | Scheduler |
| `/api/messages/*` | Comm |

## 6. Общие правила API и авторизации

- Защищённые запросы передают `Authorization: Bearer <access-token>`.
- Gateway проверяет JWT и добавляет `x-user-id`, `x-user-email`, `x-user-org-id`, `x-user-role`. Клиентские заголовки с такими именами заменяются.
- Сервисы могут повторно проверять JWT; Identity и Org выполняют такую проверку.
- Access-токен действует 15 минут; refresh-токен — 7 дней.
- JWT payload access-токена: `sub`, `email`, `orgId`, `role`, `typ: "access"`.
- `User.orgId` — источник текущего контекста организации. `OrganizationMember` хранит членство и роль. Роль может быть `null` вне организации.
- Для новых сервисов текущая реализация Case/Agreement читает `orgId` и роль из БД, чтобы не использовать устаревшие claims после смены членства.
- Ответ об ошибке имеет формат `{ "error": "текст" }`. Используются коды 400, 401, 403, 404 и 500. Сообщения валидации Zod — на русском.
- Не возвращать наружу поля `message`, `details` или `stack`, а также внутренние ошибки БД.

## 7. API Identity и Org

### Identity

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/auth/register` | Регистрация по email, паролю и необязательному ФИО |
| POST | `/api/auth/login` | Вход; `orgKey` включает корпоративный контекст |
| POST | `/api/auth/logout` | Завершение сессии и блокировка refresh-токена |
| POST | `/api/auth/refresh` | Обновление пары токенов |
| POST | `/api/auth/forgot-password` | Запрос восстановления; ответ не раскрывает наличие email |
| POST | `/api/auth/reset-password` | Одноразовая смена пароля по токену |
| GET | `/api/auth/verify?token=` | Проверка access-токена |
| GET | `/api/users/me` | Профиль текущего пользователя |
| GET | `/api/users/login-logs` | Последние 20 записей о входах |

Пароль: bcrypt, 12 rounds. Токен восстановления — случайный, одноразовый, срок действия 1 час. Смена пароля увеличивает `User.tokenVersion` и аннулирует ранее выданные refresh-токены. Forgot-password всегда возвращает `{success:true}`. Rate limit Identity: 50 запросов за 15 минут на IP.

### Org

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/org/organizations` | Создать организацию; создатель становится ADMIN |
| POST | `/api/org/organizations/join` | Вступить в организацию по API-ключу |
| POST | `/api/org/organizations/leave` | Покинуть организацию |
| GET | `/api/org/organizations/:id/members` | Список участников; доступ ADMIN |
| GET | `/api/org/organizations/me` | Текущая организация; API-ключ виден только ADMIN |

Ключ организации состоит из 6 hex-символов. В текущем MVP leave удаляет членство пользователя во всех организациях и сбрасывает `User.orgId`.

## 8. API Case

Тип дела: `personal` или `corporate`. Статусы: `new`, `in_progress`, `paused`, `completed`.

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/cases` | Создать дело |
| GET | `/api/cases` | Список с фильтрами `type`, `status`, `folderId`, `q`, `limit`, `offset` |
| GET | `/api/cases/:id` | Просмотр дела |
| PATCH | `/api/cases/:id` | Изменить название, статус, заметки или папку |
| PATCH | `/api/cases/:id/notes` | Автосохранить заметки |
| PATCH | `/api/cases/:id/status` | Изменить статус и опубликовать событие |
| DELETE | `/api/cases/:id` | Удалить дело; нельзя при наличии соглашений |
| POST | `/api/cases/folders` | Создать папку |
| GET | `/api/cases/folders` | Список папок |
| PATCH | `/api/cases/folders/:id` | Переименовать папку |
| DELETE | `/api/cases/folders/:id` | Удалить папку; дела сохраняются без папки |
| POST | `/api/cases/:id/documents` | Загрузить 1–10 файлов через `multipart/form-data`, поле `file` |
| GET | `/api/cases/:id/documents` | Список документов |
| GET | `/api/cases/:id/documents/:documentId` | Скачать документ |
| DELETE | `/api/cases/:id/documents/:documentId` | Удалить документ |

Доступ:

- Personal-дело видит только владелец.
- Corporate-дело видят владелец и члены его организации.
- Создавать corporate-дело можно только в контексте организации.
- Изменять дело и удалять его может владелец или администратор той же организации.
- Загружать документы может любой пользователь, имеющий доступ к делу.
- Тип дела и `orgId` после создания не меняются.

Файлы размером до 10 МБ каждый хранятся в `uploads/{caseId}/`; Docker Compose монтирует volume `case_uploads`. Скачивание выполняется как attachment. При удалении дела каталог файлов удаляется.

## 9. API Agreement

Статусы соглашения: `active`, `expired`. Даты принимаются в ISO 8601; `endDate` не может быть раньше `startDate`.

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/agreements` | Создать соглашение |
| GET | `/api/agreements` | Список с фильтрами `status`, `caseId`, `q`, `limit`, `offset` |
| GET | `/api/agreements/:id` | Просмотр соглашения |
| PATCH | `/api/agreements/:id` | Изменить соглашение |
| DELETE | `/api/agreements/:id` | Удалить соглашение |
| GET | `/api/agreements/:id/audit` | Получить историю изменений по времени |

RBAC:

- ADMIN видит и изменяет все соглашения своей организации и собственные.
- MEMBER видит и изменяет только созданные им соглашения.
- В личном контексте пользователь видит и изменяет только свои соглашения.
- `caseId` должен указывать на существующее и доступное пользователю дело.

Каждое изменившееся поле записывается в `AgreementAudit` в одной транзакции с обновлением. PATCH без фактических изменений не создаёт аудит и событие.

## 10. API Scheduler

Задачи принадлежат пользователю. Только владелец может читать, менять и удалять их. `caseId` необязателен.

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/tasks` | Создать задачу |
| GET | `/api/tasks` | Список с фильтрами `status`, `caseId`, `q`, `limit`, `offset` |
| GET | `/api/tasks/:id` | Просмотр задачи |
| PATCH | `/api/tasks/:id` | Изменить задачу или отметить выполнение |
| DELETE | `/api/tasks/:id` | Удалить задачу |

Незавершённые задачи сортируются выше, затем — по ближайшему сроку. Cron-воркер каждую минуту ищет незавершённые задачи со сроком в ближайший час. `reminderSentAt` предотвращает повторные напоминания; перенос срока сбрасывает отметку.

## 11. API Comm

Сообщения доступны только между пользователями одной организации. Пользователю без организации отправка недоступна.

| Метод | Путь | Назначение |
|---|---|---|
| POST | `/api/messages` | Отправить сообщение и создать уведомление получателю |
| GET | `/api/messages` | Список `inbox` или `sent`, опционально `unreadOnly`, `limit`, `offset` |
| GET | `/api/messages/unread-count` | Количество непрочитанных сообщений |
| GET | `/api/messages/:id` | Просмотр сообщения; входящее помечается прочитанным |
| PATCH | `/api/messages/:id/read` | Явно изменить статус прочтения |
| DELETE | `/api/messages/:id` | Мягко удалить у текущего пользователя |
| GET | `/api/messages/notifications` | Список уведомлений |
| PATCH | `/api/messages/notifications/read-all` | Прочитать все уведомления |
| PATCH | `/api/messages/notifications/:id/read` | Прочитать одно уведомление |

Сообщение физически удаляется после мягкого удаления обеими сторонами. Уведомления маршрутизируются под `/api/messages/notifications`, так как Gateway проксирует на Comm префикс `/api/messages/*`.

## 12. События RabbitMQ

Все exchange — `direct`, `durable: true`; публикации — persistent JSON. Очереди подписчиков durable, имена очередей имеют формат `<сервис>.<exchange>.<назначение>`.

| Exchange | Routing key | Источник и назначение |
|---|---|---|
| `auth_events` | `user_registered` | Identity: регистрация |
| `auth_events` | `user_login` | Identity: результат входа |
| `auth_events` | `password_reset_requested` | Identity: запрос сброса пароля; Comm обрабатывает ссылку |
| `auth_events` | `password_changed` | Identity: смена пароля |
| `case_events` | `case_created` | Case публикует; Scheduler создаёт задачу ознакомления |
| `case_events` | `case_status_changed` | Case публикует; Comm уведомляет владельца |
| `agreement_events` | `agreement_updated` | Agreement публикует; Comm уведомляет автора |
| `scheduler_events` | `task_reminder` | Scheduler публикует; Comm создаёт уведомление |
| `comm_events` | `message_sent` | Comm публикует событие отправки сообщения |

Публикации не должны останавливать бизнес-операцию при недоступности RabbitMQ; предусмотрены фоновые повторы. Подписчики Comm переподключаются к брокеру. Повторно ошибочные сообщения не должны бесконечно requeue-иться. Мок-брокер `scripts/mock-amqp-broker.ts` пригоден для проверки publish, но не поддерживает `basic.consume`; подписки проверяются на RabbitMQ.

## 13. Общая база и миграции

Используется одна база PostgreSQL `legaltech` и единая Prisma-схема `packages/db/prisma/schema.prisma`. Клиент импортируется из `@legaltech/db`. Модели Identity/Org: `User`, `Organization`, `OrganizationMember`, `PasswordResetToken`, `LoginLog`, `RefreshTokenBlacklist`.

Дополнительные модели: `Case`, `Document`, `Folder`, `Agreement`, `AgreementAudit`, `Task`, `Message`, `Notification`.

Важные связи и правила:

- `Task.reminderSentAt` — защита от дублей напоминаний.
- Удаление дела с соглашениями блокируется внешним ключом Restrict и возвращает понятную ошибку 400.
- При удалении папки `Case.folderId` становится `null`.
- При удалении дела задачи сохраняются, их `caseId` становится `null`.
- Документы и аудит соглашений каскадно удаляются вместе с родительскими записями; файлы на диске удаляет Case.
- Связи к User и Organization в новых моделях хранятся плоскими строковыми FK, без изменения моделей первой команды.
- Не создавайте отдельную БД и не дублируйте модели пользователей и организаций.
- Не изменяйте уже применённые миграции; добавляйте новые папки миграций с временной меткой.
- В Docker миграции применяются одноразовым сервисом `migrate` через `prisma migrate deploy`.

Для разработки схемы: внесите модель в общую Prisma-схему, задайте `DATABASE_URL`, выполните `npx prisma migrate dev --name <name>` в `packages/db`, затем сгенерируйте и соберите клиент: `npm run generate -w packages/db` и `npm run build -w packages/db`.

## 14. Конфигурация

Основной шаблон переменных: `apps/backend/.env.example`.

| Переменная | Назначение |
|---|---|
| `DATABASE_URL` | Подключение к PostgreSQL |
| `JWT_ACCESS_SECRET` | Подпись access-токенов |
| `JWT_REFRESH_SECRET` | Подпись refresh-токенов |
| `RABBITMQ_URL` | Подключение AMQP |
| `APP_URL` | Базовый URL приложения для ссылок восстановления |
| `PORT` | Порт сервиса |
| `IDENTITY_URL`, `ORG_URL`, `CASE_URL`, `AGREEMENT_URL`, `SCHEDULER_URL`, `COMM_URL` | Цели Gateway |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | Параметры rate limit Gateway |
| `UPLOADS_DIR`, `MAX_FILE_SIZE_MB` | Каталог и ограничение загрузки файлов Case |

В контейнерах сервисы используют hostname `postgres` и внутренний порт БД `5432`. При подключении приложения, запущенного на хосте, к контейнерной БД используйте опубликованный порт `5433`.

## 15. Веб-приложение

Стек: React 19, Vite, TypeScript strict, Tailwind CSS 4, TanStack Query, React Hook Form, Zod, Zustand, React Router 6, Axios.

Основные модули:

- `src/lib`: API-клиент, API-функции, auth-store, утилиты.
- `src/hooks`: авторизация и автосохранение заметок.
- `src/components`: layout, общие компоненты, UI-примитивы.
- `src/pages`: авторизация, обзор, дела, соглашения, календарь/задачи, мессенджер, настройки и профиль.

Функции: регистрация и вход, организация и участники, дела/папки/документы, заметки с debounce 2 секунды, соглашения с inline-редактированием и аудитом, задачи и календарь, мессенджер, уведомления, персональные настройки оформления.

Ограничения:

- Сохранение ФИО через `PATCH /users/me` недоступно, так как такого endpoint нет в контракте бэкенда.
- Для повторного выбора того же документа требуется изменить значение file input; input сбрасывается после загрузки.
- Если бэкенд недоступен при выходе, локальная сессия очищается, но refresh-токен может оставаться активным до истечения срока.

## 16. Мобильное приложение

Стек: React Native, Expo SDK 52, Expo Router 4, NativeWind 4, TanStack Query, Zustand, `expo-secure-store`, TypeScript strict.

Хранение refresh-токена: Android Keystore/iOS Keychain. В мобильном приложении refresh-токен передаётся в теле `/auth/refresh`; в вебе используется httpOnly cookie.

Экраны: вход, восстановление пароля, обзор, список дел, задачи, профиль/организация и деталка дела с заметками и статусом.

Ограничения:

- Создание дел и задач, а также журнал соглашений доступны в веб-версии; мобильная версия ориентирована на просмотр и быстрые действия.
- `Alert.prompt` работает только на iOS; вступление в организацию по ключу на Android направляет пользователя в веб-версию.

