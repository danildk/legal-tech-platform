// Профиль мобилки: данные пользователя, организация, выход.

import { Text, View, Pressable, Alert } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLE_LABELS } from '@legaltech/shared';
import { logoutUser } from '@/lib/api-clients';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { Card } from '@/components/ui';

export default function ProfileScreen() {
  const user = useAuthStore((state) => state.user);
  const clear = useAuthStore((state) => state.clear);

  const org = useQuery({
    queryKey: ['my-organization'],
    queryFn: async () => {
      const { data } = await api.get<{ organization: { id: string; name: string; role: 'ADMIN' | 'MEMBER' } | null }>(
        '/org/organizations/me',
      );
      return data.organization;
    },
  });

  const leave = useMutation({
    mutationFn: () => api.post('/org/organizations/leave', {}),
    onSuccess: () => {
      Alert.alert('Готово', 'Вы покинули организацию.');
      void org.refetch();
    },
  });

  const logout = useMutation({
    mutationFn: async () => {
      try {
        await logoutUser();
      } catch {
        // UC-AUTH-03: локальный стейт чистится в любом случае
      }
      await clear();
    },
    onSuccess: () => router.replace('/login'),
  });

  return (
    <View className="flex-1 gap-4">
      <Text className="text-3xl font-bold tracking-tight text-ink">Профиль</Text>

      <Card>
        <Text className="text-sm text-muted">Имя</Text>
        <Text className="mt-1 text-base font-semibold text-ink">{user?.fullName ?? '—'}</Text>
        <Text className="mt-4 text-sm text-muted">Email</Text>
        <Text className="mt-1 text-base font-semibold text-ink">{user?.email ?? '—'}</Text>
      </Card>

      <Card>
        <Text className="text-lg font-bold text-ink">Организация</Text>
        {org.data === null || org.data === undefined ? (
          <>
            <Text className="mt-1 text-sm text-muted">
              Вы работаете в личном кабинете. Вступите в организацию по ключу.
            </Text>
            <View className="mt-4">
              <JoinOrg />
            </View>
          </>
        ) : (
          <>
            <Text className="mt-1 text-base font-semibold text-ink">{org.data.name}</Text>
            <Text className="mt-1 text-sm text-muted">
              Ваша роль: {ROLE_LABELS[org.data.role]}
            </Text>
            <Pressable
              className="mt-4 min-h-11 items-center justify-center rounded-xl border border-line bg-paper"
              onPress={() =>
                Alert.alert('Покинуть организацию?', 'Корпоративные данные станут недоступны.', [
                  { text: 'Отмена', style: 'cancel' },
                  { text: 'Покинуть', style: 'destructive', onPress: () => leave.mutate() },
                ])
              }
            >
              <Text className="text-sm font-semibold text-[#8c3a2e]">Покинуть организацию</Text>
            </Pressable>
          </>
        )}
      </Card>

      <Pressable
        accessibilityRole="button"
        className="min-h-12 items-center justify-center rounded-xl bg-[#8c3a2e]"
        onPress={() => logout.mutate()}
      >
        <Text className="text-sm font-semibold text-white">
          {logout.isPending ? 'Выходим…' : 'Выйти из аккаунта'}
        </Text>
      </Pressable>
    </View>
  );
}

function JoinOrg() {
  const queryClient = useQueryClient();
  const join = useMutation({
    mutationFn: (apiKey: string) => api.post('/org/organizations/join', { apiKey }),
    onSuccess: () => {
      Alert.alert('Готово', 'Вы вступили в организацию.');
      void queryClient.invalidateQueries({ queryKey: ['my-organization'] });
    },
    onError: (error: unknown) => {
      const message =
        typeof error === 'object' && error !== null && 'response' in error
          ? 'Не удалось вступить: проверьте ключ'
          : 'Не удалось вступить';
      Alert.alert('Ошибка', message);
    },
  });

  function prompt(): void {
    Alert.prompt?.('Вступить в организацию', 'Введите ключ организации', (text) => {
      if (text !== undefined && text.trim() !== '') join.mutate(text.trim());
    });
  }

  return (
    <Pressable
      accessibilityRole="button"
      className="min-h-11 items-center justify-center rounded-xl bg-olive"
      onPress={() => (typeof Alert.prompt === 'function' ? prompt() : Alert.alert('Вступление', 'Ввод ключа доступен в веб-версии'))}
    >
      <Text className="text-sm font-semibold text-white">Вступить по ключу</Text>
    </Pressable>
  );
}
