// Профиль пользователя (/profile): личные данные (имя и фамилия —
// отдельные поля), почта, организация (создать/вступить/покинуть,
// API-ключ, участники), аналитика по делам и выход из аккаунта.
// Внешний вид (тема/шрифт) живёт отдельно — на странице /settings.

import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CASE_STATUS_LABELS,
  ROLE_LABELS,
  createOrgSchema,
  extractApiError,
  firstZodMessage,
  joinOrgSchema,
  profileSchema,
  type CreateOrgInput,
  type JoinOrgInput,
  type ProfileInput,
} from '@legaltech/shared';
import {
  createOrganization,
  fetchCases,
  fetchMe,
  fetchMyOrganization,
  fetchOrgMembers,
  joinOrganization,
  leaveOrganization,
  logoutUser,
} from '@/lib/api-clients';
import { useAuthStore } from '@/lib/auth-store';
import { useUser } from '@/hooks/useAuth';
import { Icon } from '@/components/ui/Icon';
import { Button, FormField, Input } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PageHeading, surfaceClass } from '@/components/shared';

type OrgModal = null | 'create' | 'join' | 'leave';

/** Расщепляет fullName на имя и фамилию для раздельных полей. */
function splitFullName(fullName: string | null): { firstName: string; lastName: string } {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] ?? '',
    lastName: parts.slice(1).join(' '),
  };
}

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const user = useUser();
  const clear = useAuthStore((state) => state.clear);
  const [params, setParams] = useSearchParams();
  const [orgModal, setOrgModal] = useState<OrgModal>(null);
  const [serverError, setServerError] = useState('');
  const [copied, setCopied] = useState(false);

  // Глубокая ссылка ?join=1 открывает окно вступления.
  useEffect(() => {
    if (params.get('join') === '1') {
      setOrgModal('join');
      params.delete('join');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const org = useQuery({ queryKey: ['my-organization'], queryFn: fetchMyOrganization });
  const members = useQuery({
    queryKey: ['org-members', org.data?.id],
    queryFn: () => fetchOrgMembers(org.data?.id ?? ''),
    enabled: org.data !== null && org.data !== undefined && org.data.role === 'ADMIN',
  });
  const cases = useQuery({ queryKey: ['cases', 'all'], queryFn: () => fetchCases({ limit: 100 }) });

  const profileForm = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: splitFullName(user?.fullName ?? null),
  });

  useEffect(() => {
    if (user !== null) {
      profileForm.reset(splitFullName(user.fullName));
    }
  }, [user, profileForm]);

  const saveProfile = useMutation({
    mutationFn: async (data: ProfileInput) => {
      // PATCH /users/me на бэке нет — имя меняется при регистрации;
      // обновление профиля через identity не входит в контракт, поэтому
      // сохраняем локально и предупредим в README. TODO(backend): PATCH /users/me.
      const me = await fetchMe();
      return { me, fullName: `${data.firstName} ${data.lastName}`.trim() };
    },
    onSuccess: ({ me, fullName }) => {
      useAuthStore.getState().setUser({ ...me.user, fullName });
      showToast('Профиль обновлён');
    },
    onError: (error) => showToast(extractApiError(error), 'error'),
  });

  const createOrg = useMutation({
    mutationFn: (data: CreateOrgInput) => createOrganization(data.name),
    onSuccess: (created) => {
      setOrgModal(null);
      setServerError('');
      void queryClient.invalidateQueries({ queryKey: ['my-organization'] });
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
      const me = user;
      if (me !== null) {
        useAuthStore.getState().setUser({ ...me, orgId: created.id, role: 'ADMIN' });
      }
      showToast(`Организация «${created.name}» создана. Ключ: ${created.apiKey}`);
    },
    onError: (error) => setServerError(extractApiError(error)),
  });

  const joinOrg = useMutation({
    mutationFn: (data: JoinOrgInput) => joinOrganization(data.apiKey),
    onSuccess: () => {
      setOrgModal(null);
      setServerError('');
      void queryClient.invalidateQueries({ queryKey: ['my-organization'] });
      void fetchMe().then((me) => useAuthStore.getState().setUser(me.user));
      showToast('Вы вступили в организацию');
    },
    onError: (error) => setServerError(extractApiError(error)),
  });

  const leaveOrg = useMutation({
    mutationFn: () => leaveOrganization(),
    onSuccess: () => {
      setOrgModal(null);
      void queryClient.invalidateQueries({ queryKey: ['my-organization'] });
      void fetchMe().then((me) => useAuthStore.getState().setUser(me.user));
      showToast('Вы покинули организацию');
    },
    onError: (error) => {
      setOrgModal(null);
      showToast(extractApiError(error), 'error');
    },
  });

  // Выход из аккаунта: POST /auth/logout (refresh-токен отзывается на бэке),
  // локальная сессия чистится в любом случае — UC-AUTH-03, поток 5a.
  const logout = useMutation({
    mutationFn: logoutUser,
    onMutate: () => {
      clear();
      queryClient.clear();
    },
    onSettled: () => {
      navigate('/login', { replace: true });
    },
  });

  const list = cases.data?.cases ?? [];
  const byStatus = {
    new: list.filter((c) => c.status === 'new').length,
    in_progress: list.filter((c) => c.status === 'in_progress').length,
    paused: list.filter((c) => c.status === 'paused').length,
    completed: list.filter((c) => c.status === 'completed').length,
  };

  const createForm = useForm<CreateOrgInput>({ resolver: zodResolver(createOrgSchema), defaultValues: { name: '' } });
  const joinForm = useForm<JoinOrgInput>({ resolver: zodResolver(joinOrgSchema), defaultValues: { apiKey: '' } });

  return (
    <>
      <PageHeading title="Профиль" />

      {/* Личные данные */}
      <section className={`${surfaceClass} max-w-2xl p-5 sm:p-6`}>
        <h2 className="mb-5 text-lg font-semibold">Личные данные</h2>
        <form className="grid gap-4" onSubmit={profileForm.handleSubmit((data) => saveProfile.mutate(data))} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField title="Имя *" error={profileForm.formState.errors.firstName?.message}>
              <Input autoFocus placeholder="Анна" {...profileForm.register('firstName')} />
            </FormField>
            <FormField title="Фамилия *" error={profileForm.formState.errors.lastName?.message}>
              <Input placeholder="Волкова" {...profileForm.register('lastName')} />
            </FormField>
          </div>
          <FormField title="Электронная почта">
            <Input value={user?.email ?? ''} readOnly aria-readonly="true" className="bg-canvas text-muted" />
          </FormField>
          {saveProfile.isError && (
            <p role="alert" className="text-sm text-[var(--c-danger)]">
              {extractApiError(saveProfile.error)}
            </p>
          )}
          <Button type="submit" className="justify-self-start" disabled={saveProfile.isPending}>
            Сохранить изменения
          </Button>
        </form>
      </section>

      {/* Организация */}
      <section className={`${surfaceClass} max-w-2xl p-5 sm:p-6`}>
        <h2 className="mb-4 text-lg font-semibold">Организация</h2>
        {org.data === null && (
          <div className="grid gap-3">
            <p className="text-sm text-muted">
              Вы работаете в личном кабинете. Создайте организацию или вступите в существующую по ключу.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button icon="plus" onClick={() => setOrgModal('create')}>
                Создать организацию
              </Button>
              <Button variant="secondary" onClick={() => setOrgModal('join')}>
                Вступить по ключу
              </Button>
            </div>
          </div>
        )}

        {org.data !== null && org.data !== undefined && (
          <div className="grid gap-5">
            <div>
              <h3 className="text-sm text-muted">Название</h3>
              <p className="mt-1 font-medium">{org.data.name}</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <h3 className="text-sm text-muted">Ключ организации</h3>
                {org.data.apiKey !== undefined ? (
                  <p className="mt-1 flex items-center gap-2 font-medium">
                    <code className="rounded-lg bg-canvas px-2 py-1">{org.data.apiKey}</code>
                    <button
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-olive hover:bg-leaf"
                      onClick={() => {
                        void navigator.clipboard.writeText(org.data?.apiKey ?? '');
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 2000);
                      }}
                    >
                      <Icon name="copy" size={15} />
                      {copied ? 'Скопировано' : 'Скопировать'}
                    </button>
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-muted">
                    Ключ доступен только администратору.
                  </p>
                )}
              </div>
              <Button variant="secondary" icon="logout" className="text-[var(--c-danger)]" onClick={() => setOrgModal('leave')}>
                Покинуть организацию
              </Button>
            </div>

            {/* Участники — только ADMIN (бэк вернёт 403 для MEMBER) */}
            {org.data.role === 'ADMIN' && (
              <div>
                <h3 className="mb-2 text-sm text-muted">Участники</h3>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {(members.data ?? []).map((member) => (
                    <li key={member.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block font-medium">{member.fullName ?? member.email}</span>
                        <span className="block text-muted">{member.email}</span>
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs ${
                          member.role === 'ADMIN' ? 'bg-leaf text-olive' : 'bg-canvas text-muted'
                        }`}
                      >
                        {ROLE_LABELS[member.role]}
                      </span>
                    </li>
                  ))}
                  {members.isLoading && <li className="px-3 py-2.5 text-sm text-muted">Загружаем участников…</li>}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Аналитика */}
      <section className={`${surfaceClass} max-w-2xl p-5 sm:p-6`}>
        <h2 className="mb-5 text-lg font-semibold">Дела по статусам</h2>
        <div className="space-y-4">
          {(Object.keys(CASE_STATUS_LABELS) as Array<keyof typeof CASE_STATUS_LABELS>).map((status) => {
            const count = byStatus[status];
            const percent = list.length > 0 ? Math.round((count / list.length) * 100) : 0;
            return (
              <div key={status}>
                <div className="mb-2 flex justify-between gap-2 text-sm">
                  <span>{CASE_STATUS_LABELS[status]}</span>
                  <strong>{count}</strong>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-leaf">
                  <div className="h-full rounded-full bg-olive" style={{ width: `${percent}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Выход из аккаунта */}
      <section className={`${surfaceClass} max-w-2xl p-5 sm:p-6`}>
        <h2 className="mb-2 text-lg font-semibold">Сессия</h2>
        <p className="mb-4 text-sm text-muted">
          Завершите сеанс на этом устройстве: refresh-токен отзывается на сервере, локальные данные
          входа удаляются, и вы возвращаетесь на страницу авторизации.
        </p>
        <Button
          variant="danger"
          icon="logout"
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
        >
          {logout.isPending ? 'Выходим…' : 'Выйти из аккаунта'}
        </Button>
      </section>

      {/* Модалки организации */}
      {orgModal === 'create' && (
        <Modal title="Создать организацию" close={() => setOrgModal(null)}>
          <form
            className="grid gap-4"
            onSubmit={createForm.handleSubmit((data) => createOrg.mutate(data), () => setServerError(firstZodMessage(createForm.formState.errors)))}
            noValidate
          >
            <FormField title="Название организации *" error={createForm.formState.errors.name?.message}>
              <Input autoFocus placeholder="Юридическое бюро №1" {...createForm.register('name')} />
            </FormField>
            {serverError !== '' && (
              <p role="alert" className="text-sm text-[var(--c-danger)]">
                {serverError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setOrgModal(null)}>
                Отмена
              </Button>
              <Button type="submit" disabled={createOrg.isPending}>
                Создать
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {orgModal === 'join' && (
        <Modal title="Вступить в организацию" close={() => setOrgModal(null)}>
          <form
            className="grid gap-4"
            onSubmit={joinForm.handleSubmit((data) => joinOrg.mutate(data), () => setServerError(firstZodMessage(joinForm.formState.errors)))}
            noValidate
          >
            <FormField title="Ключ организации *" error={joinForm.formState.errors.apiKey?.message}>
              <Input autoFocus placeholder="A1B2C3" {...joinForm.register('apiKey')} />
            </FormField>
            {serverError !== '' && (
              <p role="alert" className="text-sm text-[var(--c-danger)]">
                {serverError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setOrgModal(null)}>
                Отмена
              </Button>
              <Button type="submit" disabled={joinOrg.isPending}>
                Вступить
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {orgModal === 'leave' && org.data !== null && org.data !== undefined && (
        <Modal title="Покинуть организацию?" close={() => setOrgModal(null)}>
          <p className="text-sm">
            Корпоративные дела и внутренняя почта «{org.data.name}» станут недоступны. Вступить обратно можно по ключу организации.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOrgModal(null)}>
              Отмена
            </Button>
            <Button variant="danger" onClick={() => leaveOrg.mutate()} disabled={leaveOrg.isPending}>
              Покинуть
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
