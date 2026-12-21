// Запрос восстановления пароля: UC-AUTH-02.
// Сервер ВСЕГДА отвечает успехом (не раскрывает существование email),
// поэтому экран всегда показывает единое сообщение (шаг 8 сценария).

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { forgotPasswordSchema, type ForgotPasswordInput } from '@legaltech/shared';
import { forgotPassword } from '@/lib/api-clients';
import { Button, FormField, Input, linkClass } from '@/components/ui/primitives';
import { Icon } from '@/components/ui/Icon';

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const mutation = useMutation({
    mutationFn: (data: ForgotPasswordInput) => forgotPassword(data.email),
    onSuccess: () => setSent(true),
    // Даже при сетевой ошибке показываем успех: письмо могло уйти (безопасность).
    onError: () => setSent(true),
  });

  if (sent) {
    return (
      <div className="min-h-dvh bg-canvas">
        <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
          <div className="rounded-2xl border border-line bg-paper p-6 text-center shadow-[0_2px_3px_color-mix(in_srgb,var(--c-shadow)_5%,transparent)] sm:p-8">
            <span className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-leaf text-olive">
              <Icon name="mail" size={24} />
            </span>
            <h1 className="font-editorial text-2xl font-medium tracking-tight">Письмо отправлено</h1>
            <p className="mt-3 text-sm text-muted">
              Если указанный адрес зарегистрирован в системе, на него отправлено
              письмо с инструкцией по сбросу пароля.
            </p>
            <Link to="/login" className={`${linkClass} mt-6 justify-center`}>
              Вернуться ко входу <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-canvas">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
        <div className="rounded-2xl border border-line bg-paper p-6 shadow-[0_2px_3px_color-mix(in_srgb,var(--c-shadow)_5%,transparent)] sm:p-8">
          <h1 className="font-editorial text-3xl leading-tight font-medium tracking-tight">
            Восстановление пароля
          </h1>
          <p className="mt-2 mb-6 text-sm text-muted">
            Введите почту — пришлём ссылку для установки нового пароля.
          </p>

          <form
            className="grid gap-4"
            onSubmit={handleSubmit((data) => mutation.mutate(data))}
            noValidate
          >
            <FormField title="Электронная почта" error={errors.email?.message}>
              <Input
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                invalid={errors.email !== undefined}
                {...register('email')}
              />
            </FormField>

            <Button type="submit" disabled={isSubmitting || mutation.isPending}>
              {mutation.isPending ? 'Отправляем…' : 'Отправить'}
            </Button>

            <div className="flex justify-center">
              <Link className={linkClass} to="/login">
                Вернуться ко входу
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
