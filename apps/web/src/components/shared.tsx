// Заголовок страницы + бейдж статуса дела — общие блоки (Figma-паттерны).

import type { ReactNode } from 'react';
import type { CaseStatus } from '@legaltech/shared';
import { CASE_STATUS_LABELS } from '@legaltech/shared';

const statusStyles: Record<CaseStatus, string> = {
  new: 'bg-[var(--c-timber)] text-[var(--c-timber-ink)]',
  in_progress: 'bg-leaf text-[var(--c-accent-ink)]',
  paused: 'bg-[var(--c-rose)] text-[var(--c-rose-ink)]',
  completed: 'bg-[var(--c-slate)] text-[var(--c-slate-ink)]',
};

export function StatusLabel({ status }: { status: CaseStatus }) {
  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[status]}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {CASE_STATUS_LABELS[status]}
    </span>
  );
}

interface PageHeadingProps {
  title: string;
  text?: string;
  action?: ReactNode;
}

export function PageHeading({ title, text, action }: PageHeadingProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 py-1">
      <div className="min-w-0">
        <h1 className="font-editorial text-3xl leading-tight font-medium tracking-tight break-words sm:text-4xl">
          {title}
        </h1>
        {text !== undefined && <p className="mt-2 text-sm text-muted">{text}</p>}
      </div>
      {action}
    </div>
  );
}

export const surfaceClass =
  'rounded-2xl border border-line bg-paper shadow-[0_2px_3px_color-mix(in_srgb,var(--c-shadow)_5%,transparent)]';
