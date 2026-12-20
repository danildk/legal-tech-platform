// Журнал дел (FR-CASE-01/02): список с фильтрами (тип/статус/поиск),
// модальное окно создания. Для членов организации селектор «Тип дела»
// обязателен; без организации поле скрыто и тип фиксируется как personal.

import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { extractApiError, type CaseType, type CaseStatus, CASE_TYPE_LABELS } from '@legaltech/shared';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createCase, fetchCases } from '@/lib/api-clients';
import { useHasOrganization } from '@/hooks/useAuth';
import { Icon } from '@/components/ui/Icon';
import { Button, FormField, Input, Select } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PageHeading, StatusLabel, surfaceClass } from '@/components/shared';

const statusOptions: Array<{ value: '' | CaseStatus; label: string }> = [
  { value: '', label: 'Все статусы' },
  { value: 'new', label: 'Подготовка' },
  { value: 'in_progress', label: 'В производстве' },
  { value: 'paused', label: 'Приостановлено' },
  { value: 'completed', label: 'Завершено' },
];

interface CreateForm {
  title: string;
  type: CaseType | '';
}

// Локальная схема: без организации поле type скрыто и подставляется personal.
const createFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Название дела должно содержать минимум 2 символа')
    .max(200, 'Название дела слишком длинное'),
  type: z.enum(['personal', 'corporate', ''], {
    errorMap: () => ({ message: 'Поле обязательно для заполнения' }),
  }),
});

export default function CasesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const hasOrg = useHasOrganization();

  const [type, setType] = useState<'' | CaseType>(
    params.get('type') === 'corporate' || params.get('type') === 'personal' ? params.get('type') as CaseType : '',
  );
  const [status, setStatus] = useState<'' | CaseStatus>(
    (['new', 'in_progress', 'paused', 'completed'] as const).includes(params.get('status') as CaseStatus)
      ? (params.get('status') as CaseStatus)
      : '',
  );
  const [query, setQuery] = useState('');

  const [createOpen, setCreateOpen] = useState(params.get('new') === '1');
  const [serverError, setServerError] = useState('');

  // «Создать дело» из хедера: /cases?new=1 открывает модалку.
  useEffect(() => {
    if (params.get('new') === '1') {
      setCreateOpen(true);
      params.delete('new');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const cases = useQuery({
    queryKey: ['cases', type, status, query],
    queryFn: () =>
      fetchCases({
        type: type === '' ? undefined : type,
        status: status === '' ? undefined : status,
        q: query.trim() === '' ? undefined : query.trim(),
        limit: 100,
      }),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateForm>({
    resolver: zodResolver(createFormSchema),
    defaultValues: { title: '', type: '' },
  });

  const create = useMutation({
    mutationFn: (data: CreateForm) =>
      // Без организации тип не показывается и фиксируется как personal (FR-CASE-02, поток 3а).
      createCase({
        title: data.title,
        type: data.type === '' ? 'personal' : data.type,
      }),
    onSuccess: (created) => {
      setCreateOpen(false);
      setServerError('');
      reset();
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
      showToast('Дело создано');
      navigate(`/cases/${created.id}`);
    },
    onError: (error) => setServerError(extractApiError(error)),
  });

  const list = cases.data?.cases ?? [];

  return (
    <>
      <PageHeading
        title="Дела"
        text="Находите, создавайте и ведите дела в одном журнале."
        action={
          <Button icon="plus" onClick={() => setCreateOpen(true)}>
            Создать дело
          </Button>
        }
      />

      <section className={`${surfaceClass} min-w-0 overflow-hidden`}>
        <div className="flex flex-wrap gap-3 px-4 pb-4 pt-1 sm:px-5">
          <label className="relative min-w-0 flex-[2_1_13rem]">
            <span className="sr-only">Поиск по делам</span>
            <span className="pointer-events-none absolute top-3.5 left-3 text-muted">
              <Icon name="search" size={18} />
            </span>
            <Input
              className="pl-10"
              placeholder="Название дела"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <Select
            aria-label="Фильтр по статусу"
            className="flex-[1_1_10rem]"
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | CaseStatus)}
          >
            {statusOptions.map((option) => (
              <option key={option.label} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          {hasOrg && (
            <Select
              aria-label="Фильтр по типу дела"
              className="flex-[1_1_9rem]"
              value={type}
              onChange={(e) => setType(e.target.value as '' | CaseType)}
            >
              <option value="">Все дела</option>
              <option value="personal">Личные</option>
              <option value="corporate">Корпоративные</option>
            </Select>
          )}
        </div>

        <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(106px,0.95fr)_16px] gap-2 border-y border-line bg-[#f5f6ef] px-5 py-2.5 text-sm text-muted sm:grid">
          <span>Дело</span>
          <span>Тип</span>
          <span>Статус</span>
          <span />
        </div>

        {cases.isLoading && <p className="border-t border-line p-5 text-sm text-muted">Загружаем дела…</p>}
        {!cases.isLoading && list.length === 0 && (
          <p className="border-t border-line p-5 text-sm text-muted">
            Дела не найдены. Попробуйте изменить условия поиска или создайте новое дело.
          </p>
        )}
        {list.map((item) => (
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
                  Создано {new Date(item.createdAt).toLocaleDateString('ru-RU')}
                </span>
              </span>
            </span>
            <span className="col-start-1 row-start-2 text-sm text-muted sm:col-auto sm:row-auto">
              {CASE_TYPE_LABELS[item.type]}
              {item._count.documents > 0 && ` · файлов: ${item._count.documents}`}
            </span>
            <span className="col-start-1 row-start-3 sm:col-auto sm:row-auto">
              <StatusLabel status={item.status} />
            </span>
            <span className="col-start-2 row-start-1 row-span-3 self-center text-muted sm:col-auto sm:row-auto sm:row-span-1">
              <Icon name="chevron" size={16} />
            </span>
          </button>
        ))}
      </section>

      {createOpen && (
        <Modal title="Создать дело" close={() => setCreateOpen(false)}>
          <form
            className="grid gap-4"
            onSubmit={handleSubmit((data) => create.mutate(data))}
            noValidate
          >
            <FormField title="Наименование дела *" error={errors.title?.message}>
              <Input
                autoFocus
                placeholder="Например, спор по договору аренды"
                invalid={errors.title !== undefined}
                {...register('title')}
              />
            </FormField>

            {hasOrg && (
              <FormField title="Тип дела *" error={errors.type?.message}>
                <Select invalid={errors.type !== undefined} {...register('type')}>
                  <option value="" disabled>
                    Выберите тип дела
                  </option>
                  <option value="personal">Личное</option>
                  <option value="corporate">Корпоративное</option>
                </Select>
              </FormField>
            )}

            {serverError !== '' && (
              <p role="alert" className="text-sm text-[#8c3a2e]">
                {serverError}
              </p>
            )}

            <div className="mt-2 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? 'Создаём…' : 'Создать дело'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
