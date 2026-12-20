// Корпоративная почта (FR 6.1, 6.2): вкладки Входящие/Отправленные,
// список с превью, чтение письма, написание коллегам (получатель —
// участник организации из списка участников), чтение/удаление.
// Доступна только при наличии организации (компонент-редирект ниже).

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createMessageSchema,
  extractApiError,
  formatDateTime,
  type Message,
  type CreateMessageInput,
} from '@legaltech/shared';
import {
  deleteMessage,
  fetchMessage,
  fetchMessages,
  fetchMyOrganization,
  fetchOrgMembers,
  markMessageRead,
  sendMessage,
} from '@/lib/api-clients';
import { useHasOrganization } from '@/hooks/useAuth';
import { Icon } from '@/components/ui/Icon';
import { Button, FormField, Input, Select, Textarea } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PageHeading, surfaceClass } from '@/components/shared';

type Folder = 'inbox' | 'sent';

export default function MailboxPage() {
  const queryClient = useQueryClient();
  const hasOrg = useHasOrganization();
  const [folder, setFolder] = useState<Folder>('inbox');
  const [open, setOpen] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [serverError, setServerError] = useState('');

  const messages = useQuery({
    queryKey: ['messages', folder],
    queryFn: () => fetchMessages(folder),
    enabled: hasOrg,
  });

  const org = useQuery({
    queryKey: ['my-organization'],
    queryFn: fetchMyOrganization,
    enabled: hasOrg,
  });
  const members = useQuery({
    queryKey: ['org-members', org.data?.id],
    queryFn: () => fetchOrgMembers(org.data?.id ?? ''),
    enabled: hasOrg && (org.data?.role ?? '') === 'ADMIN',
  });

  const current = useQuery({
    queryKey: ['message', open],
    queryFn: () => fetchMessage(open ?? ''),
    enabled: open !== null,
  });

  const markRead = useMutation({
    mutationFn: (id: string) => markMessageRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      void queryClient.invalidateQueries({ queryKey: ['unread-count'] });
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteMessage(id),
    onSuccess: () => {
      setOpen(null);
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      void queryClient.invalidateQueries({ queryKey: ['unread-count'] });
      showToast('Письмо удалено');
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateMessageInput>({
    resolver: zodResolver(createMessageSchema),
    defaultValues: { toUserId: '', subject: '', body: '' },
  });

  const send = useMutation({
    mutationFn: (data: CreateMessageInput) =>
      sendMessage({ toUserId: data.toUserId, subject: data.subject, body: data.body }),
    onSuccess: () => {
      setComposeOpen(false);
      reset();
      setServerError('');
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      showToast('Письмо отправлено');
    },
    onError: (error) => setServerError(extractApiError(error)),
  });

  if (!hasOrg) {
    return (
      <>
        <PageHeading title="Почта" text="Внутренние сообщения вашей организации." />
        <section className={`${surfaceClass} p-6`}>
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-leaf text-olive">
              <Icon name="mail" />
            </span>
            <div>
              <h2 className="font-semibold">Почта доступна в организации</h2>
              <p className="mt-0.5 text-sm text-muted">
                Вступите в организацию, чтобы переписываться с коллегами.
              </p>
            </div>
          </div>
        </section>
      </>
    );
  }

  const list = messages.data?.messages ?? [];
  // Автодополнение получателей: список участников доступен ADMIN'у;
  // MEMBER выбирает из входящих/отправленных писем.
  const recipients: Array<{ id: string; email: string; fullName: string | null }> =
    members.data !== undefined
      ? members.data.map((m) => ({ id: m.userId, email: m.email, fullName: m.fullName }))
      : [...list]
          .map((m) => (folder === 'inbox' ? m.fromUser : m.toUser))
          .filter((u): u is NonNullable<typeof u> => u !== null);

  function openMessage(id: string): void {
    setOpen(id);
    const message = list.find((m) => m.id === id);
    if (message !== undefined && !message.isRead && folder === 'inbox') {
      markRead.mutate(id);
    }
  }

  return (
    <>
      <PageHeading
        title="Почта"
        text="Внутренние сообщения вашей организации."
        action={
          <Button icon="plus" onClick={() => setComposeOpen(true)}>
            Написать
          </Button>
        }
      />

      <section className={`${surfaceClass} min-w-0 overflow-hidden`}>
        <div className="grid grid-cols-2 gap-1 border-b border-line bg-canvas p-1">
          {(['inbox', 'sent'] as const).map((value) => (
            <button
              key={value}
              aria-pressed={folder === value}
              className={`min-h-11 rounded-xl text-sm font-medium transition-colors ${
                folder === value ? 'bg-olive text-white' : 'text-muted hover:text-ink'
              }`}
              onClick={() => setFolder(value)}
            >
              {value === 'inbox' ? 'Входящие' : 'Отправленные'}
            </button>
          ))}
        </div>

        {messages.isLoading && <p className="p-5 text-sm text-muted">Загружаем…</p>}
        {!messages.isLoading && list.length === 0 && (
          <p className="p-5 text-sm text-muted">
            {folder === 'inbox' ? 'Входящих писем нет.' : 'Вы ещё ничего не отправляли.'}
          </p>
        )}

        {list.map((message: Message) => (
          <button
            key={message.id}
            className="grid w-full gap-1 border-b border-line px-4 py-3 text-left last:border-b-0 hover:bg-[#f3f5ee] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3 sm:px-5"
            onClick={() => openMessage(message.id)}
          >
            <span className="min-w-0">
              <span className={`block text-sm ${message.isRead ? '' : 'font-semibold'}`}>
                {message.subject}
              </span>
              <span className="mt-0.5 block truncate text-sm text-muted">
                {folder === 'inbox'
                  ? message.fromUser !== null
                    ? (message.fromUser.fullName ?? message.fromUser.email)
                    : '—'
                  : message.toUser !== null
                    ? (message.toUser.fullName ?? message.toUser.email)
                    : '—'}{' '}
                · {message.body.slice(0, 60)}
              </span>
            </span>
            <span className="flex items-center gap-2 text-sm text-muted">
              {folder === 'inbox' && !message.isRead && (
                <span className="rounded-full bg-olive px-2 py-0.5 text-xs font-semibold text-white">новое</span>
              )}
              {formatDateTime(message.createdAt)}
              <Icon name="chevron" size={16} />
            </span>
          </button>
        ))}
      </section>

      {/* Чтение */}
      {open !== null && current.data !== undefined && (
        <Modal title={current.data.subject} close={() => setOpen(null)}>
          <p className="text-sm text-muted">
            От:{' '}
            {current.data.fromUser !== null
              ? (current.data.fromUser.fullName ?? current.data.fromUser.email)
              : '—'}{' '}
            · {formatDateTime(current.data.createdAt)}
          </p>
          <p className="mt-4 text-sm whitespace-pre-wrap">{current.data.body}</p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              icon="trash"
              className="text-[#8c3a2e]"
              onClick={() => remove.mutate(current.data?.id ?? '')}
            >
              Удалить
            </Button>
            <Button onClick={() => setOpen(null)}>Закрыть</Button>
          </div>
        </Modal>
      )}

      {/* Написание */}
      {composeOpen && (
        <Modal title="Новое письмо" close={() => setComposeOpen(false)}>
          <form className="grid gap-4" onSubmit={handleSubmit((data) => send.mutate(data))} noValidate>
            <FormField title="Получатель *" error={errors.toUserId?.message}>
              <Select invalid={errors.toUserId !== undefined} {...register('toUserId')}>
                <option value="" disabled>
                  Выберите коллегу
                </option>
                {recipients.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName ?? r.email}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField title="Тема *" error={errors.subject?.message}>
              <Input invalid={errors.subject !== undefined} {...register('subject')} />
            </FormField>
            <FormField title="Текст *" error={errors.body?.message}>
              <Textarea className="min-h-32" {...register('body')} />
            </FormField>
            {serverError !== '' && (
              <p role="alert" className="text-sm text-[#8c3a2e]">
                {serverError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setComposeOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" disabled={send.isPending}>
                {send.isPending ? 'Отправляем…' : 'Отправить'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
