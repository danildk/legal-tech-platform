// Установка нового пароля по ссылке из письма: UC-AUTH-04.
// Токен приходит в query (?token=...). Ссылка в письме ведёт на
// {APP_URL}/reset-password?token=... — бэкенд (identity) шлёт именно такой путь.
// FR-AUTH-06: невалидный/просроченный токен блокирует форму.
// FR-AUTH-07/08: два поля, совпадение и сложность проверяются на клиенте.

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { resetPasswordSchema, extractApiError } from '@legaltech/shared';
import { resetPassword, verifyResetToken } from '@/lib/api-clients';
import { Button, FormField, Input, linkClass } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';

type Stage = 'checking' | 'form' | 'success' | 'invalid';

/** Поля формы (без token — он живёт в URL). */
const resetFormSchema = resetPasswordSchema
  .innerType()
  .pick({ newPassword: true, confirm: true });
type ResetForm = { newPassword: string; confirm: string };

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [stage, setStage] = useState<Stage>(token === '' ? 'invalid' : 'checking');
  const [serverError, setServerError] = useState('');

  // Фоновая валидация токена до показа формы (шаг 2–3 UC-AUTH-04).
  useEffect(() => {
    if (token === '') return;
    let cancelled = false;
    verifyResetToken(token)
      .then((result) => {
        if (!cancelled) setStage(result.valid ? 'form' : 'invalid');
      })
      .catch(() => {
        if (!cancelled) setStage('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ResetForm>({
    // Поля формы: сложность newPassword + совпадение confirm.
    resolver: zodResolver(resetFormSchema),
    defaultValues: { newPassword: '', confirm: '' },
  });

  const mutation = useMutation({
    mutationFn: (data: { newPassword: string; confirm: string }) =>
      resetPassword(token, data.newPassword),
    onSuccess: () => setStage('success'),
    onError: (error) => setServerError(extractApiError(error)),
  });

  if (stage === 'checking') {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas">
        <p className="text-sm text-muted">Проверяем ссылку…</p>
      </div>
    );
  }

  if (stage === 'invalid') {
    return (
      <div className="min-h-dvh bg-canvas">
        <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
          <div className="rounded-2xl border border-line bg-paper p-6 text-center shadow-[0_2px_3px_color-mix(in_srgb,var(--c-shadow)_5%,transparent)] sm:p-8">
            <h1 className="font-editorial text-2xl font-medium tracking-tight">
              Ссылка недействительна
            </h1>
            <p className="mt-3 text-sm text-muted">
              Ссылка для восстановления недействительна или устарела. Пожалуйста,
              запросите сброс пароля заново.
            </p>
            <Link to="/forgot-password" className={`${linkClass} mt-6 justify-center`}>
              Запросить сброс заново
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (stage === 'success') {
    return (
      <div className="min-h-dvh bg-canvas">
        <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
          <div className="rounded-2xl border border-line bg-paper p-6 text-center shadow-[0_2px_3px_color-mix(in_srgb,var(--c-shadow)_5%,transparent)] sm:p-8">
            <span className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-leaf text-olive">
              <Icon name="check" size={24} />
            </span>
            <h1 className="font-editorial text-2xl font-medium tracking-tight">Пароль изменён</h1>
            <p className="mt-3 text-sm text-muted">
              Теперь вы можете войти в систему с новыми учётными данными.
            </p>
            <Button className="mt-6 w-full" onClick={() => navigate('/login')}>
              Перейти к входу
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const newPassword = watch('newPassword');

  return (
    <div className="min-h-dvh bg-canvas">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
        <div className="rounded-2xl border border-line bg-paper p-6 shadow-[0_2px_3px_color-mix(in_srgb,var(--c-shadow)_5%,transparent)] sm:p-8">
          <h1 className="font-editorial text-3xl leading-tight font-medium tracking-tight">
            Новый пароль
          </h1>
          <p className="mt-2 mb-6 text-sm text-muted">
            Придумайте пароль, который вы ещё не использовали.
          </p>

          <form
            className="grid gap-4"
            onSubmit={handleSubmit((data) => mutation.mutate(data))}
            noValidate
          >
            <FormField title="Новый пароль" error={errors.newPassword?.message}>
              <Input
                type="password"
                autoComplete="new-password"
                invalid={errors.newPassword !== undefined}
                {...register('newPassword')}
              />
            </FormField>
            <p className="-mt-2 text-sm text-muted">Минимум 8 символов, в том числе буквы и цифры.</p>

            <FormField title="Повторите пароль" error={errors.confirm?.message}>
              <Input
                type="password"
                autoComplete="new-password"
                invalid={errors.confirm !== undefined || (watch('confirm') !== '' && watch('confirm') !== newPassword)}
                {...register('confirm')}
              />
            </FormField>

            {serverError !== '' && (
              <p role="alert" className="text-sm text-[var(--c-danger)]">
                {serverError}
              </p>
            )}

            <Button type="submit" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? 'Сохраняем…' : 'Сохранить'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
