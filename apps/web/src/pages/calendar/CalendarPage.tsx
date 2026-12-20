// Календарь задач: сетка месяца CSS Grid 7 колонок (УИРС §3.3),
// дни с задачами подсвечены, клик по дню — список задач, создание и
// редактирование (в т.ч. отметка выполнения и удаление).

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createTaskSchema,
  dateKey,
  extractApiError,
  formatShortDate,
  toDateInputValue,
  type Task,
} from '@legaltech/shared';
import { createTask, deleteTask, fetchCases, fetchTasks, updateTask } from '@/lib/api-clients';
import { Icon } from '@/components/ui/Icon';
import { Button, FormField, Input, Select, Textarea, iconButtonClass } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PageHeading, surfaceClass } from '@/components/shared';
import type { CreateTaskInput } from '@legaltech/shared';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

interface CalendarState {
  month: number;
  year: number;
}

export default function CalendarPage() {
  const queryClient = useQueryClient();
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState<CalendarState>({
    month: today.getMonth(),
    year: today.getFullYear(),
  });
  const [selected, setSelected] = useState<string>(dateKey(today));
  const [editing, setEditing] = useState<Task | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [serverError, setServerError] = useState('');

  const tasks = useQuery({
    queryKey: ['tasks', 'all'],
    queryFn: () => fetchTasks({ limit: 100 }),
  });
  const cases = useQuery({ queryKey: ['cases', 'all'], queryFn: () => fetchCases({ limit: 100 }) });

  const allTasks = tasks.data?.tasks ?? [];
  const byDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of allTasks) {
      if (task.dueDate === null) continue;
      const key = dateKey(new Date(task.dueDate));
      const bucket = map.get(key) ?? [];
      bucket.push(task);
      map.set(key, bucket);
    }
    return map;
  }, [allTasks]);

  const firstDay = new Date(cursor.year, cursor.month, 1);
  const leading = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const todayKey = dateKey(today);

  function move(step: number): void {
    const next = new Date(cursor.year, cursor.month + step, 1);
    setCursor({ month: next.getMonth(), year: next.getFullYear() });
    setSelected(dateKey(next));
  }

  const selectedTasks = (byDay.get(selected) ?? []).slice().sort((a, b) => {
    const aDone = a.isCompleted ? 1 : 0;
    const bDone = b.isCompleted ? 1 : 0;
    return aDone - bDone;
  });

  const toggle = useMutation({
    mutationFn: (task: Task) => updateTask(task.id, { isCompleted: !task.isCompleted }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['tasks'] }),
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteTask(id),
    onSuccess: () => {
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      showToast('Задача удалена');
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  return (
    <>
      <PageHeading
        title="Календарь"
        text="Сроки, заседания и встречи по вашим делам."
        action={
          <Button icon="plus" onClick={() => setCreating(selected)}>
            Добавить задачу
          </Button>
        }
      />

      <section className={`${surfaceClass} grid min-w-0 gap-6 p-4 sm:p-5 md:grid-cols-2 md:gap-8`}>
        {/* Сетка месяца */}
        <div>
          <div className="mb-1 flex items-center justify-between gap-1">
            <h3 className="text-sm font-medium capitalize">
              {firstDay.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '')}
            </h3>
            <div className="flex">
              <button className={iconButtonClass} aria-label="Предыдущий месяц" onClick={() => move(-1)}>
                <Icon name="left" size={16} />
              </button>
              <button className={iconButtonClass} aria-label="Следующий месяц" onClick={() => move(1)}>
                <Icon name="chevron" size={16} />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 text-center">
            {WEEKDAYS.map((d) => (
              <span key={d} className="pb-1 text-xs font-medium text-muted">
                {d}
              </span>
            ))}
            {Array.from({ length: leading }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = i + 1;
              const key = dateKey(new Date(cursor.year, cursor.month, day));
              const has = (byDay.get(key) ?? []).some((t) => !t.isCompleted);
              const isSelected = key === selected;
              return (
                <button
                  key={day}
                  aria-label={`${day} ${firstDay.toLocaleDateString('ru-RU', { month: 'long' })}${has ? ', есть задачи' : ''}`}
                  aria-pressed={isSelected}
                  aria-current={key === todayKey ? 'date' : undefined}
                  className={`relative grid min-h-11 place-items-center rounded-lg text-sm ${
                    isSelected ? 'bg-olive font-semibold text-white' : 'hover:bg-leaf'
                  } ${key === todayKey && !isSelected ? 'font-bold text-olive' : ''}`}
                  onClick={() => setSelected(key)}
                >
                  {day}
                  {has && <span className="absolute bottom-1.5 size-1 rounded-full bg-current" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Задачи выбранного дня */}
        <div className="md:border-t-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{formatShortDate(selected)}</h3>
          </div>
          {selectedTasks.length === 0 && (
            <p className="mt-3 text-sm text-muted">
              На этот день задач нет.{' '}
              <button className="font-medium text-olive hover:underline" onClick={() => setCreating(selected)}>
                Добавить
              </button>
            </p>
          )}
          <div className="grid gap-2">
            {selectedTasks.map((task) => (
              <div
                key={task.id}
                className={`flex items-start gap-2.5 rounded-xl p-2 ${task.isCompleted ? 'bg-canvas opacity-70' : 'bg-leaf/60'}`}
              >
                <button
                  aria-label={task.isCompleted ? `Отметить «${task.title}» невыполненной` : `Отметить «${task.title}» выполненной`}
                  className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${
                    task.isCompleted ? 'bg-leaf text-olive' : 'bg-paper text-muted hover:text-olive'
                  }`}
                  onClick={() => toggle.mutate(task)}
                >
                  <Icon name={task.isCompleted ? 'check' : 'clock'} size={16} />
                </button>
                <button className="min-w-0 flex-1 text-left text-sm" onClick={() => setEditing(task)}>
                  <span className={`block font-medium ${task.isCompleted ? 'line-through' : ''}`}>
                    {task.title}
                  </span>
                  <span className="mt-0.5 block text-muted">
                    {task.case !== null ? task.case.title : 'Без привязки к делу'}
                  </span>
                </button>
                <button
                  className={`${iconButtonClass} size-9 text-[#8c3a2e]`}
                  aria-label={`Удалить «${task.title}»`}
                  onClick={() => remove.mutate(task.id)}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {creating !== null && (
        <TaskModal
          title="Новая задача"
          defaultDate={creating}
          cases={cases.data?.cases ?? []}
          serverError={serverError}
          clearError={() => setServerError('')}
          onSubmit={(data) =>
            createTask({
              title: data.title,
              description: data.description === '' ? null : data.description,
              dueDate: data.dueDate === '' ? null : data.dueDate,
              caseId: data.caseId === '' ? null : data.caseId,
            })
              .then(() => {
                setCreating(null);
                void queryClient.invalidateQueries({ queryKey: ['tasks'] });
                showToast('Задача создана');
              })
              .catch((error) => setServerError(extractApiError(error)))
          }
          close={() => setCreating(null)}
        />
      )}

      {editing !== null && (
        <TaskModal
          title="Задача"
          task={editing}
          cases={cases.data?.cases ?? []}
          serverError={serverError}
          clearError={() => setServerError('')}
          onSubmit={(data) =>
            updateTask(editing.id, {
              title: data.title,
              description: data.description === '' ? null : data.description,
              dueDate: data.dueDate === '' ? null : data.dueDate,
              caseId: data.caseId === '' ? null : data.caseId,
            })
              .then(() => {
                setEditing(null);
                void queryClient.invalidateQueries({ queryKey: ['tasks'] });
                showToast('Задача обновлена');
              })
              .catch((error) => setServerError(extractApiError(error)))
          }
          close={() => setEditing(null)}
        />
      )}
    </>
  );
}

interface TaskModalProps {
  title: string;
  task?: Task;
  defaultDate?: string;
  cases: Array<{ id: string; title: string }>;
  serverError: string;
  clearError: () => void;
  onSubmit: (data: CreateTaskInput) => Promise<void>;
  close: () => void;
}

function TaskModal({ title, task, defaultDate, cases, serverError, clearError, onSubmit, close }: TaskModalProps) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateTaskInput>({
    resolver: zodResolver(createTaskSchema),
    defaultValues: {
      title: task?.title ?? '',
      description: task?.description ?? '',
      dueDate: task?.dueDate !== null && task?.dueDate !== undefined ? toDateInputValue(task.dueDate) : defaultDate ?? '',
      caseId: task?.caseId ?? '',
    },
  });

  return (
    <Modal title={title} close={close}>
      <form
        className="grid gap-4"
        onSubmit={handleSubmit(async (data) => {
          await onSubmit(data);
        })}
        noValidate
        onChange={clearError}
      >
        <FormField title="Название *" error={errors.title?.message}>
          <Input autoFocus invalid={errors.title !== undefined} {...register('title')} />
        </FormField>
        <FormField title="Описание">
          <Textarea rows={3} className="min-h-20" {...register('description')} />
        </FormField>
        <FormField title="Срок">
          <Input type="date" {...register('dueDate')} />
        </FormField>
        <FormField title="Связанное дело">
          <Select {...register('caseId')}>
            <option value="">Без привязки</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        </FormField>
        {serverError !== '' && (
          <p role="alert" className="text-sm text-[#8c3a2e]">
            {serverError}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={close}>
            Отмена
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            Сохранить
          </Button>
        </div>
      </form>
    </Modal>
  );
}
