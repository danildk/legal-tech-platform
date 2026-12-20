// Dashboard: приветственный блок, карточки статистики, последние дела,
// мини-календарь ближайших задач, блок организации (приглашение вступить).
// Все данные — реальные запросы к API (TanStack Query).

import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { Case } from '@legaltech/shared';
import { formatShortDate } from '@legaltech/shared';
import { fetchCases, fetchMyOrganization, fetchTasks } from '@/lib/api-clients';
import { useUser } from '@/hooks/useAuth';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Button, linkClass } from '@/components/ui/primitives';
import { StatusLabel, surfaceClass } from '@/components/shared';

export default function DashboardPage() {
  const navigate = useNavigate();
  const user = useUser();

  const cases = useQuery({ queryKey: ['cases', 'all'], queryFn: () => fetchCases({ limit: 100 }) });
  const tasks = useQuery({ queryKey: ['tasks', 'active'], queryFn: () => fetchTasks({ status: 'active', limit: 100 }) });
  const org = useQuery({ queryKey: ['my-organization'], queryFn: fetchMyOrganization });

  const list: Case[] = cases.data?.cases ?? [];
  const activeTasks = (tasks.data?.tasks ?? []).filter((t) => !t.isCompleted);
  const inProgress = list.filter((c) => c.status === 'in_progress');
  const completed = list.filter((c) => c.status === 'completed');

  const firstName = (user?.fullName ?? user?.email ?? '').split(/\s+/)[0] ?? '';

  const cards: Array<{
    icon: IconName;
    value: number;
    title: string;
    caption: string;
    tone: string;
    to: string;
  }> = [
    {
      icon: 'layers',
      value: list.length,
      title: 'Всего дел',
      caption: 'В журнале дел',
      tone: 'bg-leaf text-olive',
      to: '/cases',
    },
    {
      icon: 'folder',
      value: inProgress.length,
      title: 'В производстве',
      caption: 'Активная работа',
      tone: 'bg-leaf text-olive',
      to: '/cases?status=in_progress',
    },
    {
      icon: 'clock',
      value: activeTasks.length,
      title: 'Активные задачи',
      caption: 'В календаре',
      tone: 'bg-[#f5ebd6] text-[#674919]',
      to: '/calendar',
    },
    {
      icon: 'check',
      value: completed.length,
      title: 'Завершено',
      caption: 'В архиве',
      tone: 'bg-[#ebeee7] text-[#51594e]',
      to: '/cases?status=completed',
    },
  ];

  const today = new Date();
  const hour = today.getHours();
  const greeting = hour < 6 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';

  return (
    <>
      {/* Приветствие */}
      <section className="relative isolate min-h-[227px] overflow-hidden rounded-[20px] bg-[#3b5036] px-5 py-6 text-white sm:px-8 sm:py-7">
        <div className="relative max-w-xl md:max-w-[57%]">
          <p className="mb-2.5 flex items-center gap-2 text-sm text-[#ecf0e4]">
            <Icon name="calendar" size={16} />
            <span className="first-letter:uppercase">
              {today.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}
            </span>
          </p>
          <h1 className="font-editorial text-[clamp(1.85rem,3.4vw,3.15rem)] leading-[1.12] font-medium tracking-[-.045em]">
            {greeting}, {firstName}!
          </h1>
          <p className="mt-3 max-w-[28rem] text-[15px] leading-relaxed text-[#f0f2e9]">
            Ваши дела, документы и важные сроки — в одном рабочем пространстве.
          </p>
          <Link
            to="/cases"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#afbea4] bg-[#fffefa] px-4 text-sm font-medium text-olive hover:bg-leaf"
          >
            Перейти к делам <Icon name="arrow" size={16} />
          </Link>
        </div>
      </section>

      {/* Блок организации */}
      {org.isSuccess && org.data === null && (
        <section className={`${surfaceClass} flex flex-wrap items-center justify-between gap-3 p-5`}>
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-leaf text-olive">
              <Icon name="users" />
            </span>
            <div>
              <h2 className="font-semibold">Вы работаете в личном кабинете</h2>
              <p className="mt-0.5 text-sm text-muted">
                Вступите в организацию, чтобы получить доступ к корпоративным делам и почте.
              </p>
            </div>
          </div>
          <Button onClick={() => navigate('/settings?join=1')}>Вступить в организацию</Button>
        </section>
      )}
      {org.data !== null && org.data !== undefined && (
        <section className={`${surfaceClass} flex flex-wrap items-center justify-between gap-3 p-5`}>
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-leaf text-olive">
              <Icon name="users" />
            </span>
            <div>
              <h2 className="font-semibold">{org.data.name}</h2>
              <p className="mt-0.5 text-sm text-muted">
                {org.data.role === 'ADMIN' ? 'Вы администратор этой организации' : 'Вы участник этой организации'}
              </p>
            </div>
          </div>
          <span className={`w-fit rounded-full px-2.5 py-1 text-xs ${org.data.role === 'ADMIN' ? 'bg-leaf text-olive' : 'bg-canvas text-muted'}`}>
            {org.data.role === 'ADMIN' ? 'Администратор' : 'Участник'}
          </span>
        </section>
      )}

      {/* Карточки статистики */}
      <section aria-label="Сводка" className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
        {cards.map((card) => (
          <Link
            key={card.title}
            to={card.to}
            className={`${surfaceClass} group relative flex min-w-0 flex-col items-start gap-2 px-3 py-3.5 text-left hover:border-[#9eae94] sm:px-4`}
          >
            <span className={`grid size-9 place-items-center rounded-lg ${card.tone}`}>
              <Icon name={card.icon} size={19} />
            </span>
            <span className="absolute right-3 top-4 text-muted sm:right-4">
              <Icon name="chevron" size={16} />
            </span>
            <span className="text-[29px] leading-none font-semibold tracking-[-0.055em]">
              {cases.isLoading ? '…' : card.value}
            </span>
            <span className="text-sm leading-tight font-semibold">{card.title}</span>
            <span className="text-sm text-muted">{card.caption}</span>
          </Link>
        ))}
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_318px]">
        {/* Последние дела */}
        <section className={`${surfaceClass} min-w-0 overflow-hidden`}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 sm:px-5">
            <div>
              <h2 className="text-lg font-semibold">Последние дела</h2>
              <p className="mt-1 text-sm text-muted">Недавно обновлённые производства</p>
            </div>
            <Link to="/cases" className={linkClass}>
              Все дела <Icon name="arrow" size={16} />
            </Link>
          </div>
          <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(106px,0.95fr)_16px] gap-2 border-y border-line bg-[#f5f6ef] px-5 py-2.5 text-sm text-muted sm:grid">
            <span>Дело</span>
            <span>Статус</span>
            <span>Создано</span>
            <span />
          </div>
          {list.length === 0 && !cases.isLoading && (
            <p className="border-t border-line p-5 text-sm text-muted">
              Дел пока нет. Нажмите «Создать дело», чтобы завести первое производство.
            </p>
          )}
          {list.slice(0, 5).map((item) => (
            <button
              key={item.id}
              onClick={() => navigate(`/cases/${item.id}`)}
              className="grid min-h-[66px] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b border-line px-4 py-3 text-left last:border-b-0 hover:bg-[#f3f5ee] sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(106px,0.95fr)_16px] sm:px-5"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="hidden size-9 shrink-0 place-items-center rounded-lg bg-leaf text-olive sm:grid">
                  <Icon name="folder" size={17} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium break-words">{item.title}</span>
                  <span className="mt-0.5 block text-sm text-muted">
                    {item.type === 'corporate' ? 'Корпоративное' : 'Личное'} · документов: {item._count.documents}
                  </span>
                </span>
              </span>
              <span className="col-start-1 row-start-2 sm:col-auto sm:row-auto">
                <StatusLabel status={item.status} />
              </span>
              <span className="col-start-1 row-start-3 text-sm text-muted sm:col-auto sm:row-auto">
                {formatShortDate(item.createdAt)}
              </span>
              <span className="col-start-2 row-start-1 row-span-3 self-center text-muted sm:col-auto sm:row-auto sm:row-span-1">
                <Icon name="chevron" size={16} />
              </span>
            </button>
          ))}
        </section>

        {/* Ближайшие задачи */}
        <section className={`${surfaceClass} min-w-0 p-4 sm:p-5`} aria-label="Ближайшие задачи">
          <div className="mb-3 flex items-center gap-2.5">
            <Icon name="calendar" />
            <h2 className="text-lg font-semibold">Ближайшие задачи</h2>
          </div>
          {activeTasks.length === 0 && (
            <p className="text-sm text-muted">Нет запланированных задач.</p>
          )}
          {activeTasks.slice(0, 5).map((task) => (
            <button
              key={task.id}
              onClick={() => navigate('/calendar')}
              className="mt-2 flex w-full items-start gap-2.5 rounded-lg p-1.5 text-left hover:bg-leaf"
            >
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-leaf text-olive">
                <Icon name="clock" size={16} />
              </span>
              <span className="min-w-0 text-sm">
                <span className="block font-medium">{task.title}</span>
                <span className="mt-0.5 block text-muted">
                  {task.dueDate !== null ? formatShortDate(task.dueDate) : 'Без срока'}
                  {task.case !== null && ` · ${task.case.title}`}
                </span>
              </span>
            </button>
          ))}
          <Link to="/calendar" className={`${linkClass} mt-2`}>
            Открыть календарь <Icon name="arrow" size={16} />
          </Link>
        </section>
      </div>
    </>
  );
}
