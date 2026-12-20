# @legaltech/mobile — Мобильная версия (Expo)

React Native (Expo SDK 52) + Expo Router v4 + NativeWind 4 + TanStack Query +
Zustand + expo-secure-store. TypeScript strict, без any.

## Запуск

```bash
# из корня монорепо
npm install
cd apps/mobile
npx expo start          # Expo Go: отсканируйте QR-код
```

Типы: `npm run typecheck` (из apps/mobile, strict — 0 ошибок).

### URL API

В `app.json` → `expo.extra.apiUrl`. Для Android-эмулятора берите
`http://10.0.2.2:4000/api` (10.0.2.2 — localhost хост-машины); для реального
устройства — IP компьютера в той же сети (и `expo start --tunnel` при NAT).

### Отличия от веба

| Веб | Мобилка |
| --- | --- |
| refresh в httpOnly cookie | refresh-токен в expo-secure-store, шлётся в теле `/auth/refresh` |
| React Router v6 | Expo Router (файловая маршрутизация) |
| Tailwind v4 | NativeWind 4 (палитра та же, tailwind.config.ts) |
| localStorage | Android Keystore / iOS Keychain |

Фабрика клиента и Zod-схемы — общие с вебом (`@legaltech/shared`).

## Экраны

```
src/app/
├── _layout.tsx           # Провайдеры + гидрация токена из secure-store
├── index.tsx             # редирект по наличию токена
├── login.tsx             # вход: Личный/Корпоративный + ключ (FR-AUTH-02/03)
├── forgot-password.tsx   # восстановление (всегда успех)
├── (tabs)/
│   ├── _layout.tsx       # табы: Обзор · Дела · Задачи · Профиль
│   ├── dashboard.tsx     # приветствие, сводка, ближайшие задачи
│   ├── cases.tsx         # список дел
│   ├── tasks.tsx         # задачи с отметкой выполнения
│   └── profile.tsx       # профиль, организация (вступить/покинуть), выход
└── cases/[id].tsx        # деталка дела: заметки с автосейвом (2 c), статусы
```

## Известные ограничения

- Создание дел/задач и журнал соглашений — в веб-версии; мобилка
  сфокусирована на просмотре и быстрых действиях (план на следующую итерацию).
- `Alert.prompt` доступен только на iOS: на Android кнопка «Вступить по ключу»
  подсказывает использовать веб (нужен свой modal — в бэклоге).
- NativeWind-стили у статических констант в объектах (например, tones чипов)
  применяются корректно; для анимированных компонентов используйте `cssInterop`.
