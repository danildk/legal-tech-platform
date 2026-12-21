// Экран входа мобилки: те же FR-AUTH-02/03 — переключатель личный/
// корпоративный, динамическое поле ключа организации.

import { useState } from 'react';
import { Text, Pressable, View, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { Link, router } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { loginSchema, extractApiError, type LoginInput } from '@legaltech/shared';
import { loginUser, fetchMe } from '@/lib/api-clients';
import { useAuthStore } from '@/lib/auth-store';
import { Button, Card, Field } from '@/components/ui';

export default function LoginScreen() {
  const setSession = useAuthStore((state) => state.setSession);
  const [corporate, setCorporate] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgKey, setOrgKey] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; orgKey?: string }>({});
  const [serverError, setServerError] = useState('');

  const mutation = useMutation({
    mutationFn: async () => {
      const payload: LoginInput = corporate
        ? { email, password, orgKey }
        : { email, password };
      const login = await loginUser(payload);
      await setSession(login.accessToken, login.refreshToken, {
        ...login.user,
        fullName: null,
      });
      const me = await fetchMe();
      useAuthStore.getState().setUser(me);
    },
    onSuccess: () => {
      router.replace('/(tabs)/dashboard');
    },
    onError: (error) => setServerError(extractApiError(error)),
  });

  function submit(): void {
    const payload = corporate ? { email, password, orgKey } : { email, password };
    const result = loginSchema.safeParse(payload);
    if (!result.success) {
      const fieldErrors: typeof errors = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0];
        if (key === 'email' || key === 'password' || key === 'orgKey') {
          fieldErrors[key] = issue.message;
        }
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    setServerError('');
    mutation.mutate();
  }

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-canvas"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerClassName="flex-grow px-4 py-14" keyboardShouldPersistTaps="handled">
        <Card>
          <View className="mb-6 flex-row items-center gap-3">
            <View className="size-11 items-center justify-center rounded-xl bg-olive">
              <Text className="text-xl font-bold text-white">П</Text>
            </View>
            <View>
              <Text className="text-xl font-bold tracking-tight text-ink">Практика</Text>
              <Text className="text-sm text-muted">Кабинет юриста</Text>
            </View>
          </View>

          <Text className="mb-1 text-3xl font-bold tracking-tight text-ink">Вход в кабинет</Text>
          <Text className="mb-6 text-sm text-muted">Выберите режим работы и введите учётные данные.</Text>

          {/* Переключатель контекстов (FR-AUTH-02) */}
          <View className="mb-5 flex-row gap-1 rounded-xl bg-canvas p-1">
            {(['Личный кабинет', 'Корпоративный кабинет'] as const).map((label, index) => {
              const active = corporate === (index === 1);
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  onPress={() => {
                    setCorporate(index === 1);
                    setServerError('');
                  }}
                  className={`min-h-11 flex-1 items-center justify-center rounded-lg ${active ? 'bg-olive' : ''}`}
                >
                  <Text className={`text-sm font-semibold ${active ? 'text-white' : 'text-muted'}`}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Field
            label="Электронная почта"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            error={errors.email}
            placeholder="name@example.com"
          />
          <Field
            label="Пароль"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            error={errors.password}
            placeholder="••••••••"
          />
          {corporate && (
            <Field
              label="Ключ организации"
              autoCapitalize="characters"
              value={orgKey}
              onChangeText={setOrgKey}
              error={errors.orgKey}
              placeholder="A1B2C3"
            />
          )}

          {serverError !== '' && <Text className="mb-3 text-sm text-[#8c3a2e]">{serverError}</Text>}

          <Button title={mutation.isPending ? 'Входим…' : 'Войти'} onPress={submit} disabled={mutation.isPending} />

          <View className="mt-4 flex-row justify-between">
            <Link href="/forgot-password" asChild>
              <Pressable>
                <Text className="text-sm font-semibold text-olive">Забыли пароль?</Text>
              </Pressable>
            </Link>
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
