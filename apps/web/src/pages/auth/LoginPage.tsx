// Экран входа: UC-AUTH-01.
// Переключатель «Личный кабинет / Корпоративный кабинет» (FR-AUTH-02),
// при корпоративном режиме динамически появляется поле «Ключ организации».
// Ошибки сервера показываются verbatim: 401 → «Неверный Email или пароль»
// (FR-AUTH-04), 403 → «Недействительный ключ организации...» (FR-AUTH-03).

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { loginSchema, extractApiError, type LoginInput } from '@legaltech/shared';
import { loginUser, fetchMe } from '@/lib/api-clients';
import { useAuthStore } from '@/lib/auth-store';
import { Button, FormField, Input, linkClass } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';

type Mode = 'personal' | 'corporate';

interface LoginForm extends LoginInput {
  mode: Mode;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((state) => state.setSession);
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', mode: 'personal' },
  });

  const mode = watch('mode');
  const corporate = mode === 'corporate';

  const mutation = useMutation({
    mutationFn: async (data: LoginForm) => {
      // Личный режим: orgKey не отправляется (бэк не должен видеть undefined-ключ).
      const { mode: _mode, ...payload } = data;
      const request = corporate
        ? { ...payload, orgKey: payload.orgKey ?? '' }
        : { email: payload.email, password: payload.password };
      return loginUser(request);
    },
    onSuccess: async (data) => {
      setServerError('');
      // Пользователь из ответа логина; для полноты (fullName) подтягиваем /users/me.
      setSession(data.accessToken, { ...data.user, fullName: null });
      try {
        const me = await fetchMe();
        useAuthStore.getState().setUser(me.user);
      } catch {
        // /users/me не критичен: fullName подтянется при следующем заходе
      }
      navigate('/dashboard', { replace: true });
    },
    onError: (error) => {
      setServerError(extractApiError(error));
    },
  });

  function onSubmit(data: LoginForm): void {
    mutation.mutate(data);
  }

  return (
    <div className="min-h-dvh bg-canvas">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
        <div className="rounded-2xl border border-line bg-paper p-6 shadow-[0_2px_3px_color-mix(in_srgb,var(--c-shadow)_5%,transparent)] sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-olive text-white">
              <Icon name="logo" size={25} />
            </span>
            <div>
              <p className="text-xl font-semibold tracking-[-0.04em]">Практика</p>
              <p className="text-sm text-muted">Кабинет юриста</p>
            </div>
          </div>

          <h1 className="font-editorial text-3xl leading-tight font-medium tracking-tight">
            Вход в кабинет
          </h1>
          <p className="mt-2 mb-6 text-sm text-muted">
            Выберите режим работы и введите учётные данные.
          </p>

          {/* Переключатель контекстов (FR-AUTH-02) */}
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1" role="group" aria-label="Тип кабинета">
            {(['personal', 'corporate'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => {
                  setValue('mode', value);
                  setServerError('');
                }}
                className={`inline-flex min-h-11 items-center justify-center rounded-lg px-2 text-sm font-medium transition-colors ${
                  mode === value ? 'bg-olive text-white' : 'text-muted hover:text-ink'
                }`}
              >
                {value === 'personal' ? 'Личный кабинет' : 'Корпоративный кабинет'}
              </button>
            ))}
          </div>

          <form className="grid gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <FormField title="Электронная почта" error={errors.email?.message}>
              <Input
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                invalid={errors.email !== undefined}
                {...register('email')}
              />
            </FormField>

            <FormField title="Пароль" error={errors.password?.message}>
              <span className="relative block">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="pr-12"
                  invalid={errors.password !== undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-1 top-0.5 inline-flex size-11 items-center justify-center rounded-xl hover:bg-leaf"
                >
                  <Icon name="eye" />
                </button>
              </span>
            </FormField>

            {corporate && (
              <FormField title="Ключ организации" error={errors.orgKey?.message}>
                <Input
                  placeholder="например, A1B2C3"
                  autoComplete="off"
                  invalid={errors.orgKey !== undefined}
                  {...register('orgKey', { required: corporate })}
                />
              </FormField>
            )}

            {serverError !== '' && (
              <p role="alert" className="text-sm text-[var(--c-danger)]">
                {serverError}
              </p>
            )}

            <Button type="submit" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? 'Входим…' : 'Войти'}
            </Button>

            <div className="flex flex-wrap justify-between gap-2">
              <Link className={linkClass} to="/forgot-password">
                Забыли пароль?
              </Link>
              <Link className={linkClass} to="/register">
                Создать аккаунт <Icon name="arrow" size={16} />
              </Link>
            </div>
          </form>
        </div>
        <p className="mt-4 text-center text-sm text-muted">
          Вход в корпоративный кабинет требует ключа организации от администратора.
        </p>
      </div>
    </div>
  );
}
