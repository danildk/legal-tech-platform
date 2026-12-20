// Восстановление пароля на мобилке: всегда успех (UC-AUTH-02).

import { useState } from 'react';
import { Text, Pressable, ScrollView } from 'react-native';
import { Link } from 'expo-router';
import { forgotPasswordSchema } from '@legaltech/shared';
import { Button, Card, Field } from '@/components/ui';
import { api } from '@/lib/api';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(): Promise<void> {
    const result = forgotPasswordSchema.safeParse({ email });
    if (!result.success) {
      setError(result.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      await api.post('/auth/forgot-password', { email: result.data.email });
    } catch {
      // ВСЕГДА успех — не раскрываем существование email
    }
    setPending(false);
    setSent(true);
  }

  return (
    <ScrollView contentContainerClassName="flex-grow px-4 py-14">
      <Card>
        {sent ? (
          <>
            <Text className="text-2xl font-bold text-ink">Письмо отправлено</Text>
            <Text className="mt-3 text-sm text-muted">
              Если указанный адрес зарегистрирован в системе, на него отправлено письмо с
              инструкцией по сбросу пароля.
            </Text>
            <Link href="/login" asChild>
              <Pressable className="mt-6 min-h-11 items-center justify-center">
                <Text className="text-sm font-semibold text-olive">Вернуться ко входу</Text>
              </Pressable>
            </Link>
          </>
        ) : (
          <>
            <Text className="text-3xl font-bold tracking-tight text-ink">Восстановление</Text>
            <Text className="mt-2 mb-6 text-sm text-muted">
              Введите почту — отправим ссылку для установки нового пароля.
            </Text>
            <Field
              label="Электронная почта"
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              error={error}
              placeholder="name@example.com"
            />
            <Button title={pending ? 'Отправляем…' : 'Отправить'} onPress={() => void submit()} disabled={pending} />
            <Link href="/login" asChild>
              <Pressable className="mt-4 min-h-11 items-center justify-center">
                <Text className="text-sm font-semibold text-olive">Вернуться ко входу</Text>
              </Pressable>
            </Link>
          </>
        )}
      </Card>
    </ScrollView>
  );
}
