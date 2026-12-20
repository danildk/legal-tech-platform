# @legaltech/web — Веб-версия

React 19 + Vite + TypeScript (strict) + Tailwind CSS v4 + TanStack Query +
React Hook Form + Zod + Zustand + React Router v6 + Axios.

Дизайн перенесён из Figma-прототипа «Практика — Кабинет юриста»:
палитра (olive/paper/canvas/leaf), шрифты Golos Text + Lora, сайдбар 238px,
карточки со скруглением 2xl, статусы с цветовым кодированием.

## Запуск

```bash
npm install          # из корня монорепо
npm run dev          # http://localhost:5173
npm run build        # dist/
npm run typecheck    # strict, 0 ошибок
```

Бэкенд: `docker compose up --build` в `apps/backend/` (порт 4000) или
`node scripts/mock-api.mjs` из корня (демо: demo@example.com / Demo2026 / DEMO24).

Переменные (`.env.local`): `VITE_API_URL=http://localhost:4000/api`.

## Структура

```
src/
├── lib/
│   ├── api.ts             # axios-инстанс (фабрика из @legaltech/shared)
│   ├── api-clients.ts     # все endpoint-функции по контрактам бэкенда
│   ├── auth-store.ts      # Zustand: accessToken + user
│   └── utils.ts           # cn()
├── hooks/
│   ├── useAuth.ts             # useUser, useCanManageCase, useIsOrgAdmin...
│   └── useDebouncedAutosave.ts # FR-CASE-03: debounce 2 c
├── components/
│   ├── AppLayout.tsx      # сайдбар + header + уведомления + профиль
│   ├── shared.tsx         # PageHeading, StatusLabel, surface
│   └── ui/                # primitives (Button/Input/Select/Textarea/FormField),
│                          # Modal (<dialog>), Toast, Icon (SVG из Figma)
└── pages/
    ├── auth/              # LoginPage, RegisterPage, Forgot/ResetPasswordPage
    ├── DashboardPage.tsx  # сводка, последние дела, ближайшие задачи
    ├── cases/             # CasesPage (журнал+фильтры), CaseDetailPage
    ├── agreements/        # AgreementsPage (inline-редактирование + аудит)
    ├── calendar/          # CalendarPage (сетка месяца, CRUD задач)
    ├── mail/              # MailboxPage (входящие/отправленные, письма)
    ├── AnalyticsPage.tsx  # распределение дел по статусам/типам
    └── SettingsPage.tsx   # профиль, организация (ключ, участники), аналитика
```

## Ключевые решения

- **Refresh при 401** — интерцептор в `@legaltech/shared/api-core`:
  дедупликация параллельных refresh-запросов одним промисом, повтор
  исходного запроса, при неудаче — выход на /login.
- **Автосохранение заметок** (FR-CASE-03) — `useDebouncedAutosave`:
  PATCH `/api/cases/:id/notes` через 2 с простоя, индикатор
  «Сохраняем… / Сохранено / Ошибка».
- **Inline-редактирование соглашений** — двойной клик по ячейке,
  Enter/blur — PATCH; каждое изменение пишет AgreementAudit на бэке,
  история доступна по кнопке часов.
- **Создание дела** (FR-CASE-02): пользователь без организации не видит
  селектор «Тип дела» — фиксируется personal; в организации выбор обязателен.
- **Ошибки сервера** показываются verbatim из `{ error }` (единые тексты
  «Неверный Email или пароль» и т.д. по FR-AUTH-04).

## Известные ограничения

- `PATCH /users/me` (смена ФИО) отсутствует в контракте бэкенда — экран
  профиля показывает форму, но сохранение требует доработки identity (TODO в коде).
- Загрузка документов: один и тот же файл нельзя выбрать повторно, пока
  не сменится значение input (сбрасывается после загрузки).
- Аналитика построена на `/api/cases?limit=100` (без отдельного stats-эндпоинта).
