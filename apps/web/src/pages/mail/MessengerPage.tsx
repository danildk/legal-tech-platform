// Мессенджер (FR 6.1, 6.2) — чат-интерфейс внутренней переписки
// организации: слева список диалогов (аватар, имя, роль, превью,
// время, счётчик непрочитанных, поиск), справа окно диалога
// (шапка с коллегой, пузыри сообщений, композер с Enter-отправкой
// и прикреплением файлов). Контракт API прежний: /messages.
// Доступен только при наличии организации.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  extractApiError,
  formatShortDate,
  ROLE_LABELS,
  type Message,
  type OrgMember,
} from '@legaltech/shared';
import {
  deleteMessage,
  fetchMessages,
  fetchMyOrganization,
  fetchOrgMembers,
  markMessageRead,
  sendMessage,
} from '@/lib/api-clients';
import { useHasOrganization, useUser } from '@/hooks/useAuth';
import { Icon } from '@/components/ui/Icon';
import { Button, FormField, Input } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PageHeading, surfaceClass } from '@/components/shared';

interface Thread {
  peerId: string;
  peerName: string;
  /** null — у ветки «Заметки себе» до первого сообщения. */
  last: Message | null;
  unread: number;
  lastAt: string;
}

/** Короткое время для списка диалогов: сегодня — ЧЧ:ММ, иначе дд.мм. */
function threadTime(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

function initialsOf(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '');
  return email.slice(0, 2).toUpperCase();
}

export default function MessengerPage() {
  const queryClient = useQueryClient();
  const hasOrg = useHasOrganization();
  const user = useUser();
  const currentUserId = user?.id ?? null;
  const [peer, setPeer] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  const inbox = useQuery({
    queryKey: ['messages', 'inbox'],
    queryFn: () => fetchMessages('inbox'),
    enabled: hasOrg,
  });
  const sent = useQuery({
    queryKey: ['messages', 'sent'],
    queryFn: () => fetchMessages('sent'),
    enabled: hasOrg,
  });
  const org = useQuery({ queryKey: ['my-organization'], queryFn: fetchMyOrganization, enabled: hasOrg });
  const members = useQuery({
    queryKey: ['org-members', org.data?.id],
    queryFn: () => fetchOrgMembers(org.data?.id ?? ''),
    enabled: hasOrg,
  });

  // Участники доступны всем: список чатов строят из участников организации.
  // Первой строкой — диалог с самим собой (заметки/черновики): свой профиль
  // добавляем виртуально, даже если в members его нет.
  const colleagues: OrgMember[] = useMemo(() => {
    const list = [...(members.data ?? [])];
    if (user !== null && !list.some((c) => c.userId === user.id)) {
      list.unshift({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role ?? 'MEMBER',
      });
    }
    return list;
  }, [members.data, user]);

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
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      void queryClient.invalidateQueries({ queryKey: ['unread-count'] });
      showToast('Сообщение удалено');
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  // Диалоги: одна строка на собеседника, последнее сообщение сверху.
  const threads: Thread[] = useMemo(() => {
    const all = [
      ...(inbox.data?.messages ?? []).map((m) => ({ m, incoming: true })),
      ...(sent.data?.messages ?? []).map((m) => ({ m, incoming: false })),
    ];
    // Внутри useMemo для threads
const map = new Map<string, Thread>();

for (const { m, incoming } of all) {
  // КЛЮЧЕВОЕ ИСПРАВЛЕНИЕ: Для ветки "сам с собой" всегда используем userId текущего юзера
  // Это гарантирует, что входящее и исходящее сообщение сольются в одну ветку
  const peerId = incoming ? m.fromUser?.id : m.toUser?.id;
  
  if (!peerId) continue;

  const unreadAdd = incoming && !m.isRead ? 1 : 0;
  const existing = map.get(peerId);

  if (existing === undefined) {
    map.set(peerId, {
      peerId,
      peerName: incoming 
        ? (m.fromUser?.fullName ?? m.fromUser?.email ?? 'Неизвестный') 
        : (m.toUser?.fullName ?? m.toUser?.email ?? 'Неизвестный'),
      last: m,
      unread: unreadAdd,
      lastAt: m.createdAt,
    });
  } else {
    // Обновляем счетчик непрочитанных
    existing.unread += unreadAdd;
    
    // Обновляем последнее сообщение только если оно новее
    if (m.createdAt > existing.lastAt) {
      existing.last = m;
      existing.lastAt = m.createdAt;
      // Обновляем имя, если оно было пустым или изменилось
      if (!existing.peerName || existing.peerName === 'Неизвестный') {
         existing.peerName = incoming 
           ? (m.fromUser?.fullName ?? m.fromUser?.email) 
           : (m.toUser?.fullName ?? m.toUser?.email);
      }
    }
  }
}
    return [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }, [inbox.data, sent.data]);

  // Ветка «Заметки себе» показывается всегда — даже без сообщений,
  // чтобы с ней можно было начать в любой момент.
  const threadsWithSelf = useMemo(() => {
    if (currentUserId === null) return threads;
    if (threads.some((t) => t.peerId === currentUserId)) return threads;
    const me = colleagues.find((c) => c.userId === currentUserId);
    return [
      {
        peerId: currentUserId,
        peerName: me ? (me.fullName ?? me.email) : 'Заметки себе',
        last: null,
        unread: 0,
        lastAt: '1970-01-01T00:00:00Z',
      },
      ...threads,
    ];
  }, [threads, colleagues, currentUserId]);

  const activePeerId = peer ?? threadsWithSelf[0]?.peerId ?? null;
  const activePeer = colleagues.find((c) => c.userId === activePeerId) ?? null;
  /** Диалог с самим собой — заметки/черновики. */
  const isSelfThread = activePeerId !== null && activePeerId === currentUserId;

  const visibleThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === '') return threadsWithSelf;
    // Поиск «заметки» тоже находит ветку с собой.
    const needle = q.includes('замет') ? 'заметки себе' : q;
    return threadsWithSelf.filter(
      (t) => t.peerName.toLowerCase().includes(needle) || t.peerName.toLowerCase().includes(q),
    );
  }, [threadsWithSelf, search]);

  const feed = useMemo(() => {
    if (activePeerId === null) return [];
    // Диалог с собой: сообщение входит и в inbox (мне), и в sent (от меня) —
    // берём объединение без дублей по id.
    const byId = new Map<string, Message>();
    for (const m of inbox.data?.messages ?? []) {
      if (m.fromUser?.id === activePeerId) byId.set(m.id, m);
    }
    for (const m of sent.data?.messages ?? []) {
      if (m.toUser?.id === activePeerId) byId.set(m.id, m);
    }
    return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [inbox.data, sent.data, activePeerId]);

  // Открытие диалога помечает его непрочитанные входящие прочитанными.
  useEffect(() => {
    if (activePeerId === null) return;
    for (const m of inbox.data?.messages ?? []) {
      if (m.fromUser?.id === activePeerId && !m.isRead) {
        markRead.mutate(m.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePeerId, inbox.data]);

  // Автоскролл ленты вниз при смене диалога и новых сообщениях.
  useEffect(() => {
    const node = feedRef.current;
    if (node !== null) node.scrollTop = node.scrollHeight;
  }, [activePeerId, feed.length]);

  async function submitDraft(): Promise<void> {
    const body = draft.trim();
    if (body === '' || activePeerId === null || sending) return;
    setSending(true);
    try {
      const filesNote =
        attachments.length > 0 ? `\n\n[${attachments.length} файл(ов): ${attachments.map((f) => f.name).join(', ')}]` : '';
      await sendMessage({ toUserId: activePeerId, subject: '', body: body + filesNote });
      setDraft('');
      setAttachments([]);
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      showToast('Сообщение отправлено');
    } catch (error) {
      showToast(extractApiError(error), 'error');
    } finally {
      setSending(false);
    }
  }

  if (!hasOrg) {
    return (
      <>
        <PageHeading title="Мессенджер" />
        <section className={`${surfaceClass} p-6`}>
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-leaf text-olive">
              <Icon name="chat" />
            </span>
            <div>
              <h2 className="font-semibold">Мессенджер доступен в организации</h2>
              <p className="mt-0.5 text-sm text-muted">
                Вступите в организацию, чтобы переписываться с коллегами.
              </p>
            </div>
          </div>
        </section>
      </>
    );
  }

  const peerRole = activePeer !== null ? ROLE_LABELS[activePeer.role] : null;

  return (
    <>
      <PageHeading
        title="Мессенджер"
        action={
          <Button variant="secondary" icon="plus" onClick={() => setNewChatOpen(true)}>
            Новый чат
          </Button>
        }
      />

      <section
        className={`${surfaceClass} grid h-[calc(100dvh-170px)] min-h-[560px] grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[320px_minmax(0,1fr)] md:grid-rows-1`}
      >
        {/* --- Список диалогов --- */}
        <div className="flex min-h-0 min-w-0 flex-col border-b border-line md:border-r md:border-b-0">
          <div className="flex items-center gap-2 px-4 pt-4 pb-2">
            <h2 className="text-sm font-semibold tracking-[.08em] text-muted uppercase">Чаты</h2>
          </div>
          <div className="px-4 pb-2">
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
                <Icon name="search" size={16} />
              </span>
              <Input
                aria-label="Поиск по коллегам"
                placeholder="Поиск по коллегам…"
                className="min-h-10 pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="grid max-h-[52dvh] auto-rows-auto content-start md:max-h-none md:flex-1 md:overflow-y-auto">
            {visibleThreads.length === 0 && (
              <p className="p-4 text-sm text-muted">
                Диалогов нет. Начните новый чат кнопкой «Новый чат».
              </p>
            )}
            {visibleThreads.map((thread) => (
              <button
                key={thread.peerId}
                className={`flex w-full items-start gap-2.5 border-b border-line px-4 py-3 text-left last:border-b-0 hover:bg-[var(--c-hover)] ${
                  thread.peerId === activePeerId ? 'bg-leaf' : ''
                }`}
                onClick={() => setPeer(thread.peerId)}
              >
                <span className="relative shrink-0">
                  <span className="grid size-10 place-items-center rounded-full bg-[var(--c-accent-tint)] text-sm font-semibold text-olive">
                    {initialsOf(thread.peerName, thread.peerName)}
                  </span>
                  {/* Онлайн-точка — не для ветки с самим собой */}
                  {thread.peerId === currentUserId || (
                    <span className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-paper bg-olive" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">
                      {thread.peerId === currentUserId ? 'Заметки себе' : thread.peerName}
                    </span>
                    {thread.last !== null && (
                      <span className="shrink-0 text-xs text-muted">{threadTime(thread.lastAt)}</span>
                    )}
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="truncate text-sm text-muted">
                      {thread.last === null
                        ? 'Черновики и напоминания'
                        : thread.last.fromUser === null
                          ? ''
                          : thread.last.subject !== '' ? thread.last.subject : thread.last.body}
                    </span>
                    {thread.unread > 0 && (
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-olive text-xs font-semibold text-white">
                        {thread.unread > 99 ? '99+' : thread.unread}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* --- Окно диалога --- */}
        <div className="flex min-h-0 min-w-0 flex-col">
          {activePeerId === null ? (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <div>
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-leaf text-olive">
                  <Icon name="chat" size={22} />
                </span>
                <h2 className="mt-3 font-semibold">Выберите диалог</h2>
                <p className="mt-1 text-sm text-muted">
                  История переписки появится здесь. Или начните «Новый чат».
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Шапка диалога */}
              <div className="flex items-center gap-3 border-b border-line px-4 py-3">
                <span className="relative shrink-0">
                  <span className="grid size-10 place-items-center rounded-full bg-[var(--c-accent-tint)] text-sm font-semibold text-olive">
                    {initialsOf(activePeer?.fullName ?? threadsWithSelf.find((t) => t.peerId === activePeerId)?.peerName ?? '', activePeer?.email ?? '')}
                  </span>
                  {/* Онлайн-точка — не для диалога с самим собой */}
                  {isSelfThread || (
                    <span className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-paper bg-olive" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">
                    {isSelfThread ? 'Заметки себе' : (activePeer?.fullName ?? activePeer?.email ?? threadsWithSelf.find((t) => t.peerId === activePeerId)?.peerName)}
                  </span>
                  {/* Индикатор онлайна — только точка на аватарке выше */}
                  <span className="block truncate text-xs text-muted">
                    {isSelfThread ? 'Черновики и напоминания' : (peerRole ?? 'Коллега')}
                  </span>
                </span>
              </div>

              {/* Лента сообщений */}
              <div ref={feedRef} className="grid flex-1 content-start gap-2 overflow-y-auto p-4">
                {feed.length === 0 && (
                  <div className="grid place-items-center rounded-2xl bg-canvas p-6 text-center">
                    <span className="grid size-11 place-items-center rounded-full bg-leaf text-olive">
                      <Icon name="chat" size={20} />
                    </span>
                    <h3 className="mt-3 text-sm font-semibold">Здесь начнётся ваша переписка</h3>
                    <p className="mt-1 text-sm text-muted">
                      Отправьте первое сообщение — история сохранится.
                    </p>
                  </div>
                )}
                {feed.map((m) => {
                  // Исходящее — от меня: fromUserId совпадает с профилем.
                  const outgoing = m.fromUser?.id === currentUserId;
                  return (
                    <div
                      key={m.id}
                      className={`group flex max-w-[85%] flex-col rounded-2xl px-3.5 py-2.5 text-sm ${
                        outgoing
                          ? 'ml-auto bg-olive text-white'
                          : 'bg-[var(--c-bubble-in)] text-[var(--c-bubble-in-ink)]'
                      }`}
                    >
                      {m.subject !== '' && <span className="mb-0.5 font-semibold">{m.subject}</span>}
                      <span className="whitespace-pre-wrap break-words">{m.body}</span>
                      <span
                        className={`mt-1 flex items-center gap-2 text-xs ${
                          outgoing ? 'text-white/70' : 'text-muted'
                        }`}
                      >
                        {formatShortDate(m.createdAt)},{' '}
                        {new Date(m.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                        {/* Удаление — только для собственных сообщений */}
                        {outgoing && (
                          <button
                            type="button"
                            className="opacity-0 transition-opacity group-hover:opacity-100 hover:underline"
                            aria-label={`Удалить сообщение «${m.subject !== '' ? m.subject : m.body.slice(0, 30)}»`}
                            onClick={() => remove.mutate(m.id)}
                          >
                            удалить
                          </button>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Композер */}
              <div className="border-t border-line p-3 sm:p-4">
                {attachments.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {attachments.map((file, index) => (
                      <span
                        key={`${file.name}-${index}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-canvas px-2 py-1 text-xs text-muted"
                      >
                        <Icon name="paperclip" size={13} />
                        {file.name}
                        <button
                          type="button"
                          aria-label={`Убрать файл ${file.name}`}
                          className="text-muted hover:text-[var(--c-danger)]"
                          onClick={() => setAttachments(attachments.filter((_, i) => i !== index))}
                        >
                          <Icon name="close" size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    aria-label="Прикрепить файл"
                    title="Прикрепить файл"
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-olive hover:bg-leaf"
                    onClick={() => fileInput.current?.click()}
                  >
                    <Icon name="paperclip" size={18} />
                  </button>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      setAttachments([...attachments, ...Array.from(e.target.files ?? [])]);
                      e.target.value = '';
                    }}
                  />
                  <textarea
                    aria-label="Сообщение"
                    placeholder="Написать сообщение…"
                    className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-[var(--c-line-strong)] bg-paper px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus-visible:outline-olive"
                    rows={1}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void submitDraft();
                      }
                    }}
                  />
                  <button
                    type="button"
                    aria-label="Отправить сообщение"
                    title="Отправить"
                    className="grid size-11 shrink-0 place-items-center rounded-xl bg-olive text-white hover:bg-[var(--c-accent-deep)] disabled:bg-leaf disabled:text-muted"
                    disabled={draft.trim() === '' || sending || activePeerId === null}
                    onClick={() => void submitDraft()}
                  >
                    <Icon name="arrow" size={18} />
                  </button>
                </div>
                <p className="mt-1.5 hidden text-xs text-muted sm:block">
                  Enter — отправить, Shift+Enter — новая строка
                </p>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Новый чат: выбор коллеги */}
      {newChatOpen && (
        <NewChatModal
          colleagues={colleagues.filter((c) => c.userId !== activePeerId && c.userId !== currentUserId)}
          close={() => setNewChatOpen(false)}
          onPick={(id) => {
            setPeer(id);
            setNewChatOpen(false);
          }}
        />
      )}
    </>
  );
}

function NewChatModal({
  colleagues,
  close,
  onPick,
}: {
  colleagues: OrgMember[];
  close: () => void;
  onPick: (peerId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const visible = colleagues.filter((c) => {
    const haystack = `${c.fullName ?? ''} ${c.email}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  return (
    <Modal title="Новый чат" close={close}>
      <div className="grid gap-3">
        <FormField title="Коллега">
          <Input
            autoFocus
            placeholder="Поиск по имени или почте…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </FormField>
        {visible.length === 0 && (
          <p className="text-sm text-muted">
            Подходящих коллег нет. Участников добавляет администратор организации.
          </p>
        )}
        <div className="grid max-h-72 gap-1 overflow-y-auto">
          {visible.map((c) => (
            <button
              key={c.userId}
              className="flex items-center gap-2.5 rounded-xl p-2.5 text-left hover:bg-leaf"
              onClick={() => onPick(c.userId)}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--c-accent-tint)] text-sm font-semibold text-olive">
                {initialsOf(c.fullName ?? '', c.email)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{c.fullName ?? c.email}</span>
                <span className="block truncate text-sm text-muted">{c.email}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
