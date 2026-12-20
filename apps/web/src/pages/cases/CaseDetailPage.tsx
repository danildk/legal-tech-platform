// Карточка дела (FR-CASE-03): заметки с автосохранением (debounce 2 c),
// документы (загрузка/скачивание/удаление), смена статуса, связанные
// соглашения и задачи, удаление дела. RBAC: редактирование — владелец
// или ADMIN организации (кнопки скрыты для остальных).

import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CASE_STATUS_LABELS,
  CASE_TYPE_LABELS,
  extractApiError,
  formatDateTime,
  formatFileSize,
  type CaseStatus,
} from '@legaltech/shared';
import {
  changeCaseStatus,
  createTask,
  deleteCase,
  deleteDocument,
  fetchAgreements,
  fetchCase,
  fetchDocuments,
  fetchTasks,
  saveCaseNotes,
  updateCase,
  uploadDocuments,
} from '@/lib/api-clients';
import { useCanManageCase } from '@/hooks/useAuth';
import { useDebouncedAutosave } from '@/hooks/useDebouncedAutosave';
import { Icon } from '@/components/ui/Icon';
import { Button, Input, Select, Textarea, linkClass } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PageHeading, StatusLabel, surfaceClass } from '@/components/shared';

const statusFlow: CaseStatus[] = ['new', 'in_progress', 'paused', 'completed'];

const autosaveHints: Record<string, string> = {
  idle: 'Заметки сохраняются автоматически.',
  typing: 'Сохраняем…',
  saving: 'Сохраняем…',
  saved: 'Сохранено',
  error: 'Не удалось сохранить. Проверьте соединение.',
};

export default function CaseDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [serverError, setServerError] = useState('');
  const [taskDraft, setTaskDraft] = useState({ title: '', dueDate: '', linkToCase: true });
  const fileInput = useRef<HTMLInputElement>(null);

  const caseQuery = useQuery({ queryKey: ['case', id], queryFn: () => fetchCase(id) });
  const documents = useQuery({ queryKey: ['documents', id], queryFn: () => fetchDocuments(id) });
  const agreements = useQuery({
    queryKey: ['agreements', { caseId: id }],
    queryFn: () => fetchAgreements({ caseId: id }),
  });
  const tasks = useQuery({
    queryKey: ['tasks', { caseId: id }],
    queryFn: () => fetchTasks({ caseId: id }),
  });

  const item = caseQuery.data;
  const canManage = useCanManageCase(item ?? {
    id: '',
    title: '',
    type: 'personal',
    status: 'new',
    notes: null,
    userId: '',
    orgId: null,
    folderId: null,
    createdAt: '',
    updatedAt: '',
    _count: { documents: 0, agreements: 0, tasks: 0 },
  });

  const notes = useDebouncedAutosave(item?.notes ?? '', async (value) => {
    await saveCaseNotes(id, value);
  });

  // Быстрое добавление задачи в карточке дела: привязка к делу включена
  // по умолчанию, но её можно снять — задача сохранится без дела.
  const addTask = useMutation({
    mutationFn: (data: { title: string; dueDate: string; linkToCase: boolean }) =>
      createTask({
        title: data.title,
        description: null,
        dueDate: data.dueDate === '' ? null : data.dueDate,
        caseId: data.linkToCase ? id : null,
      }),
    onSuccess: () => {
      setTaskDraft({ title: '', dueDate: '', linkToCase: true });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      showToast('Задача добавлена');
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const statusMutation = useMutation({
    mutationFn: (status: CaseStatus) => changeCaseStatus(id, status),
    onSuccess: (updated) => {
      showToast(`Статус: ${CASE_STATUS_LABELS[updated.status].toLowerCase()}`);
      void queryClient.invalidateQueries({ queryKey: ['case', id] });
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const renameMutation = useMutation({
    mutationFn: (title: string) => updateCase(id, { title }),
    onSuccess: () => {
      setEditOpen(false);
      setServerError('');
      void queryClient.invalidateQueries({ queryKey: ['case', id] });
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
      showToast('Изменения сохранены');
    },
    onError: (error) => setServerError(extractApiError(error)),
  });

  const upload = useMutation({
    mutationFn: (files: File[]) => uploadDocuments(id, files),
    onSuccess: () => {
      showToast('Файлы загружены');
      void queryClient.invalidateQueries({ queryKey: ['documents', id] });
      void queryClient.invalidateQueries({ queryKey: ['case', id] });
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const removeDoc = useMutation({
    mutationFn: (documentId: string) => deleteDocument(id, documentId),
    onSuccess: () => {
      showToast('Документ удалён');
      void queryClient.invalidateQueries({ queryKey: ['documents', id] });
      void queryClient.invalidateQueries({ queryKey: ['case', id] });
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const removeCase = useMutation({
    mutationFn: () => deleteCase(id),
    onSuccess: () => {
      showToast('Дело удалено');
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
      navigate('/cases', { replace: true });
    },
    onError: (error) => {
      setRemoveOpen(false);
      showToast(extractApiError(error), 'error');
    },
  });

  if (caseQuery.isLoading) {
    return <p className="text-sm text-muted">Загружаем карточку дела…</p>;
  }

  if (caseQuery.isError || item === undefined) {
    return (
      <div className={`${surfaceClass} p-6`}>
        <h1 className="text-lg font-semibold">Дело не найдено</h1>
        <p className="mt-2 text-sm text-muted">
          Возможно, оно удалено или у вас нет прав доступа.
        </p>
        <Link to="/cases" className={`${linkClass} mt-4`}>
          <Icon name="left" size={16} /> К списку дел
        </Link>
      </div>
    );
  }

  function download(documentId: string): void {
    // Требует Authorization — качаем через fetch и blob.
    void (async () => {
      try {
        const { api } = await import('@/lib/api');
        const response = await api.get(`/cases/${id}/documents/${documentId}`, {
          responseType: 'blob',
        });
        const url = URL.createObjectURL(response.data as Blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = '';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) {
        showToast(extractApiError(error), 'error');
      }
    })();
  }

  const docList = documents.data ?? [];

  return (
    <>
      <Link className={linkClass} to="/cases">
        <Icon name="left" size={16} /> К списку дел
      </Link>
      <PageHeading
        title={item.title}
        action={
          canManage && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon="edit" onClick={() => setEditOpen(true)}>
                Переименовать
              </Button>
              <Select
                aria-label="Статус дела"
                className="w-auto"
                value={item.status}
                disabled={statusMutation.isPending}
                onChange={(e) => statusMutation.mutate(e.target.value as CaseStatus)}
              >
                {statusFlow.map((status) => (
                  <option key={status} value={status}>
                    {CASE_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </div>
          )
        }
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_318px]">
        <div className="min-w-0 space-y-5">
          <section className={`${surfaceClass} grid gap-4 p-5 sm:grid-cols-2`}>
            <div>
              <h2 className="mb-2 text-sm text-muted">Статус</h2>
              <StatusLabel status={item.status} />
            </div>
            <div>
              <h2 className="mb-2 text-sm text-muted">Тип</h2>
              <p>{CASE_TYPE_LABELS[item.type]}</p>
            </div>
            <div>
              <h2 className="mb-2 text-sm text-muted">Документов</h2>
              <p>{item._count.documents}</p>
            </div>
            <div>
              <h2 className="mb-2 text-sm text-muted">Обновлено</h2>
              <p>{formatDateTime(item.updatedAt)}</p>
            </div>
          </section>

          {/* Заметки с автосохранением (FR-CASE-03) */}
          <section className={`${surfaceClass} p-5`}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Заметки по делу</h2>
              <span
                className={`text-sm ${notes.status === 'error' ? 'text-[var(--c-danger)]' : 'text-muted'}`}
                role="status"
              >
                {autosaveHints[notes.status]}
              </span>
            </div>
            <Textarea
              aria-label="Заметки по делу"
              placeholder="Запишите важные детали: контакты, сроки, следующее действие"
              value={notes.value}
              disabled={!canManage}
              onChange={(e) => notes.setValue(e.target.value)}
            />
          </section>

          {/* Документы */}
          <section className={`${surfaceClass} p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Документы</h2>
              {canManage && (
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-paper px-4 text-sm font-medium hover:bg-leaf">
                  <Icon name="upload" size={17} />
                  {upload.isPending ? 'Загружаем…' : 'Добавить файл'}
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    aria-label="Добавить файлы к делу"
                    className="sr-only"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (files.length > 0) upload.mutate(files);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
            {docList.length === 0 && (
              <p className="mt-2 text-sm text-muted">К делу пока не прикреплены файлы.</p>
            )}
            <ul>
              {docList.map((doc) => (
                <li key={doc.id} className="mt-1 flex items-center justify-between gap-2 border-t border-line pt-1">
                  <button
                    className={`${linkClass} min-w-0 text-left break-all`}
                    onClick={() => download(doc.id)}
                  >
                    <Icon name="file" size={16} />
                    {doc.fileName}
                    <span className="text-muted"> · {formatFileSize(doc.fileSize)}</span>
                  </button>
                  {canManage && (
                    <button
                      className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-[var(--c-danger)] hover:bg-leaf"
                      aria-label={`Удалить ${doc.fileName}`}
                      onClick={() => removeDoc.mutate(doc.id)}
                    >
                      <Icon name="trash" size={17} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {/* Соглашения дела */}
          <section className={`${surfaceClass} p-5`}>
            <h2 className="text-lg font-semibold">Соглашения</h2>
            {(agreements.data?.agreements ?? []).length === 0 && (
              <p className="mt-2 text-sm text-muted">
                По этому делу ещё нет соглашений.{' '}
                <Link to="/agreements" className="text-olive hover:underline">
                  Завести в журнале
                </Link>
                .
              </p>
            )}
            <ul className="mt-2">
              {(agreements.data?.agreements ?? []).map((agreement) => (
                <li key={agreement.id} className="flex items-center justify-between gap-2 border-t border-line py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium">{agreement.number}</span>
                    <span className="block text-muted">
                      {agreement.clientName} · {agreement.subject}
                    </span>
                  </span>
                  <span
                    className={`w-fit shrink-0 rounded-full px-2.5 py-1 text-xs ${
                      agreement.status === 'active' ? 'bg-leaf text-olive' : 'bg-canvas text-muted'
                    }`}
                  >
                    {agreement.status === 'active' ? 'Действует' : 'Завершено'}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Задачи дела */}
          <section className={`${surfaceClass} p-5`}>
            <h2 className="text-lg font-semibold">Задачи</h2>
            {(tasks.data?.tasks ?? []).length === 0 && (
              <p className="mt-2 text-sm text-muted">
                Задач нет. Добавьте первую ниже или{' '}
                <Link to="/calendar" className="text-olive hover:underline">
                  в календаре
                </Link>
                .
              </p>
            )}
            <ul className="mt-2">
              {(tasks.data?.tasks ?? []).map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-2 border-t border-line py-2 text-sm">
                  <span className={`min-w-0 ${task.isCompleted ? 'line-through opacity-60' : ''}`}>
                    {task.title}
                  </span>
                  <span className="shrink-0 text-muted">
                    {task.dueDate !== null ? formatDateTime(task.dueDate) : 'Без срока'}
                  </span>
                </li>
              ))}
            </ul>
            {/* Быстрое добавление задачи: привязка к этому делу опциональна */}
            <form
              className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-[minmax(0,1fr)_auto]"
              onSubmit={(e) => {
                e.preventDefault();
                const title = taskDraft.title.trim();
                if (title.length < 2) {
                  showToast('Название задачи должно содержать минимум 2 символа', 'error');
                  return;
                }
                addTask.mutate(taskDraft);
              }}
            >
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-center">
                <Input
                  aria-label="Название задачи"
                  placeholder="Новая задача…"
                  value={taskDraft.title}
                  onChange={(e) => setTaskDraft({ ...taskDraft, title: e.target.value })}
                />
                <Input
                  type="date"
                  aria-label="Срок задачи"
                  value={taskDraft.dueDate}
                  onChange={(e) => setTaskDraft({ ...taskDraft, dueDate: e.target.value })}
                />
                <label className="flex items-center gap-2 text-sm text-muted">
                  <input
                    type="checkbox"
                    className="size-4 accent-[#3b5036]"
                    checked={taskDraft.linkToCase}
                    onChange={(e) => setTaskDraft({ ...taskDraft, linkToCase: e.target.checked })}
                  />
                  Привязать к делу
                </label>
              </div>
              <Button type="submit" disabled={addTask.isPending} className="justify-self-start sm:justify-self-end">
                {addTask.isPending ? '…' : 'Добавить'}
              </Button>
            </form>
          </section>

          {canManage && (
            <Button variant="secondary" icon="trash" className="text-[var(--c-danger)]" onClick={() => setRemoveOpen(true)}>
              Удалить дело
            </Button>
          )}
        </div>
      </div>

      {/* Переименование */}
      {editOpen && item !== undefined && (
        <Modal title="Переименовать дело" close={() => setEditOpen(false)}>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const title = String(form.get('title') ?? '').trim();
              if (title !== '') renameMutation.mutate(title);
            }}
          >
            <label className="grid gap-2 text-sm font-medium">
              Наименование дела
              <Input name="title" defaultValue={item.title} autoFocus required minLength={2} />
            </label>
            {serverError !== '' && (
              <p role="alert" className="text-sm text-[var(--c-danger)]">
                {serverError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" disabled={renameMutation.isPending}>
                Сохранить
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Удаление с подтверждением */}
      {removeOpen && item !== undefined && (
        <Modal title="Удалить дело?" close={() => setRemoveOpen(false)}>
          <p className="text-sm">
            Дело «{item.title}», его заметки и прикреплённые файлы будут удалены безвозвратно.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRemoveOpen(false)}>
              Отмена
            </Button>
            <Button variant="danger" onClick={() => removeCase.mutate()} disabled={removeCase.isPending}>
              Удалить
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
