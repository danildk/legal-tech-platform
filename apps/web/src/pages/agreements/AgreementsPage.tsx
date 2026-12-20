// Журнал соглашений (FR 4.x): таблица с inline-редактированием ячеек
// (contenteditable-подход из УИРС §3.3), модалка создания, история
// изменений (audit) по каждой записи. RBAC: MEMBER редактирует только
// свои записи, ADMIN — все записи организации (кнопки скрыты).

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AGREEMENT_FIELD_LABELS,
  AGREEMENT_STATUS_LABELS,
  extractApiError,
  formatDateTime,
  formatShortDate,
  type Agreement,
  type AgreementAudit,
  createAgreementSchema,
  type CreateAgreementInput,
} from '@legaltech/shared';
import {
  createAgreement,
  deleteAgreement,
  fetchAgreementAudit,
  fetchAgreements,
  fetchCases,
  updateAgreement,
} from '@/lib/api-clients';
import { useCanEditAgreement } from '@/hooks/useAuth';
import { Icon } from '@/components/ui/Icon';
import { Button, FormField, Input, Select, Textarea } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PageHeading, surfaceClass } from '@/components/shared';

/** Inline-редактируемая ячейка: двойной клик -> input -> Enter/blur сохраняет. */
function EditableCell({
  value,
  enabled,
  onCommit,
  type = 'text',
  className,
}: {
  value: string;
  enabled: boolean;
  onCommit: (next: string) => void;
  type?: 'text' | 'date';
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!enabled) {
    return <span className={className}>{value === '' ? '—' : value}</span>;
  }

  if (editing) {
    function commit(): void {
      setEditing(false);
      const trimmed = draft.trim();
      if (trimmed !== value) onCommit(trimmed);
    }
    return (
      <input
        autoFocus
        type={type}
        className="min-h-9 w-full rounded-lg border border-[#c5cabd] bg-paper px-2 py-1 text-sm"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setDraft(value);
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={`${className ?? ''} block w-full truncate rounded-lg px-1 py-0.5 text-left hover:bg-leaf`}
      title="Двойной клик — редактировать"
      onDoubleClick={() => {
        setDraft(value);
        setEditing(true);
      }}
    >
      {value === '' ? '—' : value}
      <Icon name="edit" size={12} className="ml-1 inline opacity-40" />
    </button>
  );
}

export default function AgreementsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'' | 'active' | 'expired'>('');
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [serverError, setServerError] = useState('');
  const [auditFor, setAuditFor] = useState<Agreement | null>(null);

  const agreements = useQuery({
    queryKey: ['agreements', statusFilter, query],
    queryFn: () =>
      fetchAgreements({
        status: statusFilter === '' ? undefined : statusFilter,
        q: query.trim() === '' ? undefined : query.trim(),
        limit: 100,
      }),
  });
  const cases = useQuery({ queryKey: ['cases', 'all'], queryFn: () => fetchCases({ limit: 100 }) });

  const audit = useQuery({
    queryKey: ['agreement-audit', auditFor?.id],
    queryFn: () => fetchAgreementAudit(auditFor?.id ?? ''),
    enabled: auditFor !== null,
  });

  const update = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, string | null> }) =>
      updateAgreement(id, payload),
    onSuccess: () => {
      showToast('Соглашение обновлено');
      void queryClient.invalidateQueries({ queryKey: ['agreements'] });
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteAgreement(id),
    onSuccess: () => {
      showToast('Соглашение удалено');
      void queryClient.invalidateQueries({ queryKey: ['agreements'] });
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateAgreementInput>({
    resolver: zodResolver(createAgreementSchema),
    defaultValues: {
      number: '',
      caseId: '',
      clientName: '',
      clientDetails: '',
      subject: '',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '',
    },
  });

  const create = useMutation({
    mutationFn: (data: CreateAgreementInput) =>
      createAgreement({
        number: data.number,
        caseId: data.caseId,
        clientName: data.clientName,
        clientDetails: data.clientDetails === '' ? undefined : data.clientDetails,
        subject: data.subject,
        startDate: data.startDate,
        endDate: data.endDate === '' ? null : data.endDate,
      }),
    onSuccess: () => {
      setCreateOpen(false);
      reset();
      setServerError('');
      void queryClient.invalidateQueries({ queryKey: ['agreements'] });
      showToast('Соглашение создано');
    },
    onError: (error) => setServerError(extractApiError(error)),
  });

  const list = agreements.data?.agreements ?? [];
  const caseList = cases.data?.cases ?? [];

  return (
    <>
      <PageHeading
        title="Соглашения"
        text="Журнал соглашений с доверителями. Двойной клик по ячейке — редактирование."
        action={
          <Button icon="plus" onClick={() => setCreateOpen(true)}>
            Новое соглашение
          </Button>
        }
      />

      <section className={`${surfaceClass} min-w-0 overflow-hidden`}>
        <div className="flex flex-wrap gap-3 px-4 pb-4 pt-1 sm:px-5">
          <label className="relative min-w-0 flex-[2_1_13rem]">
            <span className="sr-only">Поиск по соглашениям</span>
            <span className="pointer-events-none absolute top-3.5 left-3 text-muted">
              <Icon name="search" size={18} />
            </span>
            <Input
              className="pl-10"
              placeholder="Номер, доверитель или предмет"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <Select
            aria-label="Фильтр по статусу"
            className="flex-[1_1_10rem]"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | 'active' | 'expired')}
          >
            <option value="">Все соглашения</option>
            <option value="active">Действующие</option>
            <option value="expired">Завершённые</option>
          </Select>
        </div>

        <div className="hidden gap-2 border-y border-line bg-[#f5f6ef] px-5 py-2.5 text-sm text-muted md:grid md:grid-cols-[130px_minmax(120px,0.9fr)_minmax(0,1.6fr)_110px_110px_96px_auto]">
          <span>Номер</span>
          <span>Доверитель</span>
          <span>Предмет поручения</span>
          <span>Начало</span>
          <span>Окончание</span>
          <span>Статус</span>
          <span />
        </div>

        {agreements.isLoading && <p className="border-t border-line p-5 text-sm text-muted">Загружаем…</p>}
        {!agreements.isLoading && list.length === 0 && (
          <p className="border-t border-line p-5 text-sm text-muted">
            Соглашений не найдено. Создайте первую запись кнопкой «Новое соглашение».
          </p>
        )}

        {list.map((agreement) => (
          <AgreementRow
            key={agreement.id}
            agreement={agreement}
            onUpdate={(payload) => update.mutate({ id: agreement.id, payload })}
            onAudit={() => setAuditFor(agreement)}
            onDelete={() => remove.mutate(agreement.id)}
          />
        ))}
      </section>

      {/* Создание */}
      {createOpen && (
        <Modal title="Новое соглашение" close={() => setCreateOpen(false)}>
          <form className="grid gap-4" onSubmit={handleSubmit((data) => create.mutate(data))} noValidate>
            <FormField title="Номер *" error={errors.number?.message}>
              <Input placeholder="например, СГ-042" invalid={errors.number !== undefined} {...register('number')} />
            </FormField>
            <FormField title="Дело *" error={errors.caseId?.message}>
              <Select invalid={errors.caseId !== undefined} {...register('caseId')}>
                <option value="" disabled>
                  Выберите дело
                </option>
                {caseList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField title="Доверитель *" error={errors.clientName?.message}>
              <Input placeholder="Иванов И. И." invalid={errors.clientName !== undefined} {...register('clientName')} />
            </FormField>
            <FormField title="Предмет поручения *" error={errors.subject?.message}>
              <Input placeholder="Представительство в суде" invalid={errors.subject !== undefined} {...register('subject')} />
            </FormField>
            <FormField title="Реквизиты доверителя">
              <Textarea rows={3} placeholder="Паспорт, адрес, телефон" className="min-h-20" {...register('clientDetails')} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField title="Дата начала *" error={errors.startDate?.message}>
                <Input type="date" invalid={errors.startDate !== undefined} {...register('startDate')} />
              </FormField>
              <FormField title="Дата окончания" error={errors.endDate?.message}>
                <Input type="date" {...register('endDate')} />
              </FormField>
            </div>

            {serverError !== '' && (
              <p role="alert" className="text-sm text-[#8c3a2e]">
                {serverError}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? 'Сохраняем…' : 'Создать'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Аудит */}
      {auditFor !== null && (
        <Modal title={`История изменений · ${auditFor.number}`} close={() => setAuditFor(null)}>
          {audit.isLoading && <p className="text-sm text-muted">Загружаем историю…</p>}
          {(audit.data ?? []).length === 0 && !audit.isLoading && (
            <p className="text-sm text-muted">Изменений пока не было.</p>
          )}
          <ul className="grid gap-2">
            {(audit.data ?? []).map((entry: AgreementAudit) => (
              <li key={entry.id} className="rounded-xl bg-canvas p-3 text-sm">
                <p className="font-medium">
                  {AGREEMENT_FIELD_LABELS[entry.field] ?? entry.field}:{' '}
                  {entry.oldValue === null || entry.oldValue === '' ? '—' : `"${entry.oldValue}"`} →{' '}
                  {entry.newValue === null || entry.newValue === '' ? '—' : `"${entry.newValue}"`}
                </p>
                <p className="mt-0.5 text-muted">{formatDateTime(entry.timestamp)}</p>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

function AgreementRow({
  agreement,
  onUpdate,
  onAudit,
  onDelete,
}: {
  agreement: Agreement;
  onUpdate: (payload: Record<string, string | null>) => void;
  onAudit: () => void;
  onDelete: () => void;
}) {
  const canEdit = useCanEditAgreement(agreement);

  function setStatus(next: string): void {
    if (next === agreement.status) return;
    onUpdate({ status: next });
  }

  return (
    <div className="grid gap-2 border-b border-line px-4 py-3 last:border-b-0 hover:bg-[#f9faf5] md:grid-cols-[130px_minmax(120px,0.9fr)_minmax(0,1.6fr)_110px_110px_96px_auto] md:items-center md:gap-2 md:px-5">
      <EditableCell
        value={agreement.number}
        enabled={canEdit}
        onCommit={(number) => onUpdate({ number })}
        className="text-sm font-semibold"
      />
      <EditableCell
        value={agreement.clientName}
        enabled={canEdit}
        onCommit={(clientName) => onUpdate({ clientName })}
        className="text-sm"
      />
      <EditableCell
        value={agreement.subject}
        enabled={canEdit}
        onCommit={(subject) => onUpdate({ subject })}
        className="text-sm"
      />
      <span className="text-sm text-muted">{formatShortDate(agreement.startDate)}</span>
      <span className="text-sm text-muted">{formatShortDate(agreement.endDate)}</span>
      {canEdit ? (
        <Select
          aria-label={`Статус соглашения ${agreement.number}`}
          className="min-h-9 w-auto py-1 text-xs"
          value={agreement.status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="active">{AGREEMENT_STATUS_LABELS.active}</option>
          <option value="expired">{AGREEMENT_STATUS_LABELS.expired}</option>
        </Select>
      ) : (
        <span
          className={`w-fit rounded-full px-2.5 py-1 text-xs ${
            agreement.status === 'active' ? 'bg-leaf text-olive' : 'bg-canvas text-muted'
          }`}
        >
          {AGREEMENT_STATUS_LABELS[agreement.status]}
        </span>
      )}
      <div className="flex items-center gap-1">
        <button
          className="inline-flex size-9 items-center justify-center rounded-lg text-olive hover:bg-leaf"
          aria-label={`История изменений ${agreement.number}`}
          title="История изменений"
          onClick={onAudit}
        >
          <Icon name="clock" size={16} />
        </button>
        {canEdit && (
          <button
            className="inline-flex size-9 items-center justify-center rounded-lg text-[#8c3a2e] hover:bg-leaf"
            aria-label={`Удалить ${agreement.number}`}
            title="Удалить"
            onClick={onDelete}
          >
            <Icon name="trash" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
