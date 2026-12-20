// Аналитика: распределение дел по статусам и типам (данные /api/cases).

import { useQuery } from '@tanstack/react-query';
import { CASE_STATUS_LABELS, CASE_TYPE_LABELS, formatDate } from '@legaltech/shared';
import { fetchCases } from '@/lib/api-clients';
import { PageHeading, surfaceClass, StatusLabel } from '@/components/shared';
import type { CaseStatus } from '@legaltech/shared';

const statuses: CaseStatus[] = ['new', 'in_progress', 'paused', 'completed'];

export default function AnalyticsPage() {
  const cases = useQuery({ queryKey: ['cases', 'all'], queryFn: () => fetchCases({ limit: 100 }) });
  const list = cases.data?.cases ?? [];

  const byStatus = statuses.map((status) => ({
    status,
    count: list.filter((c) => c.status === status).length,
  }));
  const personal = list.filter((c) => c.type === 'personal').length;
  const corporate = list.filter((c) => c.type === 'corporate').length;
  const max = Math.max(1, ...byStatus.map((s) => s.count));

  const documentsTotal = list.reduce((sum, c) => sum + c._count.documents, 0);
  const agreementsTotal = list.reduce((sum, c) => sum + c._count.agreements, 0);
  const tasksTotal = list.reduce((sum, c) => sum + c._count.tasks, 0);

  return (
    <>
      <PageHeading title="Аналитика" text="Посмотрите, сколько дел на каждом этапе." />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: 'Дел всего', value: list.length },
          { title: 'Личных дел', value: personal },
          { title: 'Корпоративных дел', value: corporate },
          { title: 'Документов', value: documentsTotal },
        ].map((card) => (
          <div key={card.title} className={`${surfaceClass} flex flex-col gap-2 p-4`}>
            <span className="text-[29px] leading-none font-semibold tracking-[-0.055em]">
              {cases.isLoading ? '…' : card.value}
            </span>
            <span className="text-sm leading-tight font-semibold">{card.title}</span>
          </div>
        ))}
      </section>

      <section className={`${surfaceClass} p-5 sm:p-6`}>
        <h2 className="mb-5 text-lg font-semibold">Дела по статусам</h2>
        <div className="space-y-5">
          {byStatus.map(({ status, count }) => (
            <div key={status}>
              <div className="mb-2 flex justify-between gap-2 text-sm">
                <span>{CASE_STATUS_LABELS[status]}</span>
                <strong>{count}</strong>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-leaf">
                <div
                  className="h-full rounded-full bg-olive"
                  style={{ width: `${(count / max) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={`${surfaceClass} p-5 sm:p-6`}>
        <h2 className="mb-4 text-lg font-semibold">Недавно обновлённые</h2>
        {list.length === 0 && <p className="text-sm text-muted">Дел пока нет.</p>}
        <div className="grid gap-2">
          {list.slice(0, 6).map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-sm first:border-t-0 first:pt-0"
            >
              <span className="min-w-0 font-medium">
                {item.title}
                <span className="ml-2 text-muted">{CASE_TYPE_LABELS[item.type]}</span>
              </span>
              <span className="flex items-center gap-3 text-muted">
                <StatusLabel status={item.status} />
                <span className="hidden sm:inline">{formatDate(item.updatedAt)}</span>
                <span>док.: {item._count.documents} · согл.: {item._count.agreements} · задач: {item._count.tasks}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <p className="text-sm text-muted">
        Всего соглашений по делам: {agreementsTotal} · задач: {tasksTotal}
      </p>
    </>
  );
}
