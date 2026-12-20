// Общий каркас приложения: сайдбар (Figma, 238px) со всей навигацией —
// колокольчик уведомлений, мессенджер, настройки и карточка профиля
// внизу (единственный вход в /profile).
// Гидрация: при монтировании подтягиваем /users/me (accessToken мог
// остаться в localStorage с прошлой сессии).
//
// Счётчики не смешиваются: колокольчик считает непрочитанные
// УВЕДОМЛЕНИЯ (тот же запрос /messages/notifications, что и поповер),
// бейдж мессенджера — непрочитанные СООБЩЕНИЯ (/messages/unread-count).
// Поповер уведомлений рендерится через портал в body с fixed-
// позиционированием от кнопки: сайдбар имеет overflow-y-auto, и
// обычный absolute-потомок внутри него обрезался бы по краю.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Notification } from '@legaltech/shared';
import { formatShortDate } from '@legaltech/shared';
import { fetchMe, fetchNotifications, fetchUnreadCount, markAllNotificationsRead } from '@/lib/api-clients';
import { useAuthStore } from '@/lib/auth-store';
import { useUser } from '@/hooks/useAuth';
import { Icon, type IconName } from '@/components/ui/Icon';
import { showToast } from '@/components/ui/Toast';

const nav: Array<{ to: string; icon: IconName; label: string }> = [
  { to: '/dashboard', icon: 'home', label: 'Обзор' },
  { to: '/cases', icon: 'folder', label: 'Дела' },
  { to: '/calendar', icon: 'calendar', label: 'Календарь' },
  { to: '/agreements', icon: 'doc', label: 'Соглашения' },
];

const orgNav: Array<{ to: string; icon: IconName; label: string }> = [
  { to: '/messenger', icon: 'chat', label: 'Мессенджер' },
];

// Профиль открывается только с нижней карточки с именем —
// отдельного пункта в меню нет.
const secondaryNav: Array<{ to: string; icon: IconName; label: string }> = [
  { to: '/settings', icon: 'settings', label: 'Настройки' },
];

function initials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '');
  return email.slice(0, 2).toUpperCase();
}

/** Позиция поповера относительно кнопки колокольчика (fixed-координаты). */
function popoverStyle(anchor: DOMRect): CSSProperties {
  const width = 340;
  // Не вылезаем за правый край экрана на узких вьюпортах.
  const left = Math.min(anchor.left, window.innerWidth - width - 12);
  return {
    position: 'fixed',
    top: anchor.bottom + 8,
    left: Math.max(12, left),
    width: Math.min(width, window.innerWidth - 24),
    maxHeight: '70dvh',
  };
}

export default function AppLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useUser();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = useState<CSSProperties>({});

  // Гидрация профиля.
  useEffect(() => {
    if (user === null) {
      fetchMe()
        .then((me) => useAuthStore.getState().setUser(me.user))
        .catch(() => {
          // Токен мёртв — интерцептор уже увёл бы на /login при первом запросе.
        });
    }
  }, [user]);

  // Единственный источник для колокольчика и поповера — список уведомлений.
  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: () => fetchNotifications(false),
    refetchInterval: 60_000,
  });

  // Бейдж мессенджера — отдельный счётчик непрочитанных сообщений.
  const unreadMessages = useQuery({
    queryKey: ['unread-count'],
    queryFn: fetchUnreadCount,
    refetchInterval: 60_000,
  });

  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: (count) => {
      showToast(`Отмечено как прочитанные: ${count}`);
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  // Закрытие дропдауна уведомлений по клику вне / Esc.
  useEffect(() => {
    if (!notifOpen) return;
    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node;
      // Поповер живёт в body-портале — проверяем и его, и кнопку-якорь.
      const inside =
        (notifRef.current !== null && notifRef.current.contains(target)) ||
        (popoverRef.current !== null && popoverRef.current.contains(target)) ||
        (bellRef.current !== null && bellRef.current.contains(target));
      if (!inside) {
        setNotifOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') setNotifOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen]);

  // Позиция поповера пересчитывается при открытии, скролле и ресайзе.
  useLayoutEffect(() => {
    if (!notifOpen) return;
    const update = () => {
      const anchor = bellRef.current?.getBoundingClientRect();
      if (anchor !== undefined) setPopoverPos(popoverStyle(anchor));
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [notifOpen]);

  const hasOrg = user !== null && user.orgId !== null;
  const items: Notification[] = notifications.data?.notifications.slice(0, 8) ?? [];
  // Бейдж колокольчика = непрочитанные из ТОГО ЖЕ списка, что в поповере.
  const unreadNotifications = notifications.data?.notifications.filter((n) => !n.isRead).length ?? 0;
  const unreadMessagesCount = unreadMessages.data ?? 0;

  function closeMobileNav(): void {
    setMobileNavOpen(false);
  }

  const linkClass = ({ isActive }: { isActive: boolean }): string =>
    `flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm ${
      isActive ? 'bg-leaf font-semibold text-olive' : 'text-muted hover:bg-canvas hover:text-ink'
    }`;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[238px_minmax(0,1fr)]">
      {/* --- Сайдбар --- */}
      <aside
        className={`${mobileNavOpen ? 'flex' : 'hidden'} border-r border-line bg-paper px-4 pb-4 pt-5 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:overflow-y-auto ${
          mobileNavOpen ? 'fixed inset-y-0 left-0 z-30 w-[min(85vw,255px)] overflow-y-auto shadow-xl' : ''
        } flex-col`}
        aria-label="Основная навигация"
      >
        <button
          className="mb-7 flex min-h-12 items-center gap-3 rounded-lg px-1.5 text-left"
          onClick={() => {
            navigate('/dashboard');
            closeMobileNav();
          }}
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-olive text-white">
            <Icon name="logo" size={25} />
          </span>
          <span>
            <span className="block text-xl font-semibold tracking-[-0.04em]">Практика</span>
            <span className="block text-sm text-muted">Кабинет юриста</span>
          </span>
        </button>

        <nav className="grid gap-1">
          <p className="mb-1 px-2.5 text-xs font-semibold tracking-[.11em] text-muted uppercase">
            Рабочее пространство
          </p>
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={linkClass}
              onClick={closeMobileNav}
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
            </NavLink>
          ))}
          {hasOrg && (
            <>
              <p className="mt-4 mb-1 px-2.5 text-xs font-semibold tracking-[.11em] text-muted uppercase">
                Организация
              </p>
              {orgNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={linkClass}
                  onClick={closeMobileNav}
                >
                  <Icon name={item.icon} size={19} />
                  <span>{item.label}</span>
                  {unreadMessagesCount > 0 && (
                    <span className="ml-auto rounded-full bg-olive px-2 py-0.5 text-xs font-semibold text-white">
                      {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </>
          )}

          {/* Уведомления (колокольчик): бейдж и поповер читают один список */}
          <div className="relative mt-1" ref={notifRef}>
            <button
              ref={bellRef}
              className={`${linkClass({ isActive: false })} w-full`}
              aria-expanded={notifOpen}
              aria-label={`Уведомления${unreadNotifications > 0 ? `, непрочитанных: ${unreadNotifications}` : ''}`}
              onClick={() => setNotifOpen(!notifOpen)}
            >
              <span className="relative text-olive">
                <Icon name="bell" size={19} />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full border border-paper bg-[var(--c-warn)]" />
                )}
              </span>
              <span>Уведомления</span>
              {unreadNotifications > 0 && (
                <span className="ml-auto rounded-full bg-olive px-2 py-0.5 text-xs font-semibold text-white">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </nav>

        <div className="mt-6 grid gap-1 border-t border-line pt-4">
          {secondaryNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={linkClass}
              onClick={closeMobileNav}
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>

        <div className="mt-auto pt-6">
          <button
            onClick={() => {
              navigate('/profile');
              closeMobileNav();
            }}
            className="flex min-h-[60px] w-full items-center gap-2.5 rounded-xl border border-line bg-canvas p-2.5 text-left hover:bg-leaf"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--c-accent-tint)] text-sm font-semibold text-olive">
              {initials(user?.fullName ?? '', user?.email ?? '')}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {user?.fullName ?? user?.email ?? 'Профиль'}
              </span>
              <span className="block text-sm text-muted">Мой профиль</span>
            </span>
            <Icon name="chevron" size={15} />
          </button>
        </div>
      </aside>

      {/* Поповер уведомлений — портал в body, fixed-позиция от кнопки.
          Внутри сайдбара (overflow-y-auto) он бы обрезался по краю. */}
      {notifOpen &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Уведомления"
            className="z-50 overflow-y-auto rounded-2xl border border-line bg-paper p-3 shadow-xl"
            style={popoverPos}
          >
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <h2 className="text-sm font-semibold">Уведомления</h2>
              {unreadNotifications > 0 && (
                <button
                  className="text-sm font-medium text-olive hover:underline"
                  onClick={() => markAll.mutate()}
                  disabled={markAll.isPending}
                >
                  Прочитать все
                </button>
              )}
            </div>
            {notifications.isLoading && (
              <p className="p-2 text-sm text-muted">Загружаем…</p>
            )}
            {!notifications.isLoading && items.length === 0 && (
              <p className="p-2 text-sm text-muted">Уведомлений нет.</p>
            )}
            <div className="grid gap-1">
              {items.map((n) => (
                <div
                  key={n.id}
                  className={`flex items-start gap-2 rounded-xl p-2.5 text-sm ${
                    n.isRead ? 'opacity-60' : 'bg-[var(--c-hover)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      n.isRead ? 'bg-line' : 'bg-olive'
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium">{n.title}</span>
                    <span className="block text-muted">{n.message}</span>
                    <span className="block text-xs text-muted">{formatShortDate(n.createdAt)}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}

      {mobileNavOpen && (
        <button
          aria-label="Закрыть навигацию"
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-20 bg-[var(--c-overlay)] lg:hidden"
        />
      )}

      <div className="min-w-0">
        {/* Хедер удалён: контент поднят к верху страницы, навигация для
            мобильных — плавающая кнопка меню, «Создать дело» — на стр. «Дела». */}
        <button
          aria-label="Открыть навигацию"
          aria-expanded={mobileNavOpen}
          className="fixed left-4 top-4 z-20 inline-flex size-11 items-center justify-center rounded-xl border border-line bg-paper text-olive shadow-md lg:hidden"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
        >
          <Icon name="menu" />
        </button>

        <main className="mx-auto max-w-[1560px] space-y-5 px-4 py-5 sm:px-7 sm:py-6 xl:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
