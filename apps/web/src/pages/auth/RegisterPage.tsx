// Регистрация: email + пароль (минимум 8 символов, буквы и цифры —
// FR-AUTH-08) + опциональное ФИО. После регистрации — сразу логин
// в личный кабинет (без orgKey, orgId: null).

import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import {
  registerSchema,
  extractApiError,
  type RegisterInput,
} from '@legaltech/shared';
import { registerUser as apiRegister, loginUser, fetchMe } from '@/lib/api-clients';
import { useAuthStore } from '@/lib/auth-store';
import { Button, FormField, Input, linkClass } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';

interface RegisterForm extends RegisterInput {
  confirm: string;
}

const registerFormSchema = registerSchema
  .extend({
    confirm: z.string().min(1, 'Повторите пароль'),
  })
  .refine((data) => data.password === data.confirm, {
    path: ['confirm'],
    message: 'Пароли не совпадают',
  });

export default function RegisterPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((state) => state.setSession);
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { email: '', password: '', confirm: '', fullName: '' },
  });

  const mutation = useMutation({
    mutationFn: async (data: RegisterForm) => {
      const { confirm: _confirm, ...payload } = data;
      await apiRegister(payload);
      return loginUser({ email: payload.email, password: payload.password });
    },
    onSuccess: async (login) => {
      setSession(login.accessToken, { ...login.user, fullName: null });
      try {
        const me = await fetchMe();
        useAuthStore.getState().setUser(me.user);
      } catch {
        // fullName не критичен
      }
      navigate('/dashboard', { replace: true });
    },
    onError: (error) => setServerError(extractApiError(error)),
  });

  function onSubmit(data: RegisterForm): void {
    mutation.mutate(data);
  }

  return (
    <div className="min-h-dvh bg-canvas">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
        <div className="rounded-2xl border border-line bg-paper p-6 shadow-[0_2px_3px_#28352105] sm:p-8">
          <h1 className="font-editorial text-3xl leading-tight font-medium tracking-tight">
            Регистрация
          </h1>
          <p className="mt-2 mb-6 text-sm text-muted">
            Создайте личный кабинет. Организацию можно подключить после входа.
          </p>

          <form className="grid gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <FormField title="Имя и фамилия" error={errors.fullName?.message}>
              <Input autoComplete="name" placeholder="Иванов Иван" {...register('fullName')} />
            </FormField>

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
                  autoComplete="new-password"
                  className="pr-12"
                  invalid={errors.password !== undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-1 top-0.5 inline-flex size-11 items-center justify-center rounded-xl hover:bg-leaf"
                >
                  <Icon name="eye" />
                </button>
              </span>
            </FormField>
            <p className="-mt-2 text-sm text-muted">Минимум 8 символов, в том числе буквы и цифры.</p>

            <FormField title="Повторите пароль" error={errors.confirm?.message}>
              <Input
                type="password"
                autoComplete="new-password"
                invalid={errors.confirm !== undefined}
                {...register('confirm')}
              />
            </FormField>

            {serverError !== '' && (
              <p role="alert" className="text-sm text-[#8c3a2e]">
                {serverError}
              </p>
            )}

            <Button type="submit" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
            </Button>

            <div className="flex justify-center">
              <Link className={linkClass} to="/login">
                Уже есть аккаунт? Войти
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
