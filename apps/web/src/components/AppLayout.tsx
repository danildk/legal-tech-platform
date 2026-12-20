// Общий каркас приложения: сайдбар (Figma, 238px), header с поиском,
// колокольчик уведомлений, кнопка «Создать дело» и профильное меню.
// Гидрация: при монтировании подтягиваем /users/me (accessToken мог
// остаться в localStorage с прошлой сессии).

import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Notification } from '@legaltech/shared';
import { formatShortDate } from '@legaltech/shared';
import { fetchMe, fetchNotifications, fetchUnreadCount, logoutUser, markAllNotificationsRead } from '@/lib/api-clients';
import { useAuthStore } from '@/lib/auth-store';
import { useUser } from '@/hooks/useAuth';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Button, iconButtonClass } from '@/components/ui/primitives';
import { showToast } from '@/components/ui/Toast';

const nav: Array<{ to: string; icon: IconName; label: string }> = [
  { to: '/dashboard', icon: 'home', label: 'Обзор' },
  { to: '/cases', icon: 'folder', label: 'Дела' },
  { to: '/calendar', icon: 'calendar', label: 'Календарь' },
  { to: '/agreements', icon: 'doc', label: 'Соглашения' },
  { to: '/analytics', icon: 'chart', label: 'Аналитика' },
];

const orgNav: Array<{ to: string; icon: IconName; label: string }> = [
  { to: '/mailbox', icon: 'mail', label: 'Почта' },
];

const secondaryNav: Array<{ to: string; icon: IconName; label: string }> = [
  { to: '/settings', icon: 'settings', label: 'Настройки' },
];

function initials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '');
  return email.slice(0, 2).toUpperCase();
}

export default function AppLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useUser();
  const clear = useAuthStore((state) => state.clear);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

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

  const unread = useQuery({
    queryKey: ['unread-count'],
    queryFn: fetchUnreadCount,
    refetchInterval: 60_000,
  });

  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: () => fetchNotifications(false),
    enabled: notifOpen,
  });

  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: (count) => {
      showToast(`Отмечено как прочитанные: ${count}`);
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['unread-count'] });
    },
  });

  const logout = useMutation({
    mutationFn: logoutUser,
    onMutate: () => {
      // UC-AUTH-03, поток 5a: локальный стейт чистится в любом случае.
      clear();
      queryClient.clear();
      navigate('/login', { replace: true });
    },
  });

  // Закрытие дропдаунов по клику вне.
  useEffect(() => {
    function onPointerDown(event: PointerEvent): void {
      if (notifRef.current !== null && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current !== null && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const hasOrg = user?.orgId !== null && user !== null && user.orgId !== null;
  const unreadCount = unread.data ?? 0;
  const items: Notification[] = notifications.data?.notifications.slice(0, 8) ?? [];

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
                  {item.to === '/mailbox' && unreadCount > 0 && (
                    <span className="ml-auto rounded-full bg-olive px-2 py-0.5 text-xs font-semibold text-white">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </>
          )}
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
              navigate('/settings');
              closeMobileNav();
            }}
            className="flex min-h-[60px] w-full items-center gap-2.5 rounded-xl border border-line bg-canvas p-2.5 text-left hover:bg-leaf"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#dce5d4] text-sm font-semibold text-olive">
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

      {mobileNavOpen && (
        <button
          aria-label="Закрыть навигацию"
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-20 bg-[#22291f]/35 lg:hidden"
        />
      )}

      <div className="min-w-0">
        {/* --- Header --- */}
        <header className="border-b border-line bg-paper">
          <div className="mx-auto flex min-h-[66px] max-w-[1560px] items-center justify-between gap-1 px-3 sm:px-7 xl:px-8">
            <div className="flex min-w-0 items-center gap-2 text-sm text-muted">
              <button
                aria-label="Открыть навигацию"
                aria-expanded={mobileNavOpen}
                className={`${iconButtonClass} lg:hidden`}
                onClick={() => setMobileNavOpen(!mobileNavOpen)}
              >
                <Icon name="menu" />
              </button>
              <span className="hidden sm:inline">Рабочее пространство</span>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-3">
              {/* Уведомления */}
              <div className="relative" ref={notifRef}>
                <button
                  aria-label={`Уведомления${unreadCount > 0 ? `, непрочитанных: ${unreadCount}` : ''}`}
                  className={`${iconButtonClass} relative text-olive`}
                  onClick={() => setNotifOpen(!notifOpen)}
                >
                  <Icon name="bell" />
                  {unreadCount > 0 && (
                    <span className="absolute right-2.5 top-2.5 size-2 rounded-full border border-paper bg-[#9c6b33]" />
                  )}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 z-40 mt-2 max-h-[70dvh] w-[min(92vw,360px)] overflow-y-auto rounded-2xl border border-line bg-paper p-3 shadow-xl">
                    <div className="mb-2 flex items-center justify-between gap-2 px-1">
                      <h2 className="text-sm font-semibold">Уведомления</h2>
                      {unreadCount > 0 && (
                        <button
                          className="text-sm font-medium text-olive hover:underline"
                          onClick={() => markAll.mutate()}
                          disabled={markAll.isPending}
                        >
                          Прочитать все
                        </button>
                      )}
                    </div>
                    {items.length === 0 && (
                      <p className="p-2 text-sm text-muted">Уведомлений нет.</p>
                    )}
                    <div className="grid gap-1">
                      {items.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-xl p-2.5 text-sm ${n.isRead ? 'opacity-70' : 'bg-canvas'}`}
                        >
                          <p className="font-medium">{n.title}</p>
                          <p className="mt-0.5 text-muted">{n.message}</p>
                          <p className="mt-1 text-xs text-muted">{formatShortDate(n.createdAt)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Профиль-меню */}
              <div className="relative" ref={profileRef}>
                <button
                  aria-label="Меню профиля"
                  className={iconButtonClass}
                  onClick={() => setProfileOpen(!profileOpen)}
                >
                  <Icon name="down" size={18} />
                </button>
                {profileOpen && (
                  <div className="absolute right-0 z-40 mt-2 w-56 rounded-2xl border border-line bg-paper p-2 shadow-xl">
                    <button
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-canvas"
                      onClick={() => {
                        setProfileOpen(false);
                        navigate('/settings');
                      }}
                    >
                      <Icon name="settings" size={17} />
                      Настройки
                    </button>
                    <button
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-[#8c3a2e] hover:bg-canvas"
                      onClick={() => logout.mutate()}
                      disabled={logout.isPending}
                    >
                      <Icon name="logout" size={17} />
                      Выйти
                    </button>
                  </div>
                )}
              </div>

              <Button onClick={() => navigate('/cases?new=1')} icon="plus" className="hidden sm:inline-flex">
                Создать дело
              </Button>
              <button
                aria-label="Создать дело"
                className={`${iconButtonClass} bg-olive text-white sm:hidden`}
                onClick={() => navigate('/cases?new=1')}
              >
                <Icon name="plus" />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1560px] space-y-5 px-4 py-5 sm:px-7 sm:py-6 xl:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
