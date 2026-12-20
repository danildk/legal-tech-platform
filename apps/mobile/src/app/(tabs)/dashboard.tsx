// Dashboard мобилки: приветствие, сводка, ближайшие задачи.

import { useEffect } from 'react';
import { ScrollView, Text, View, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { CASE_STATUS_LABELS, formatShortDate } from '@legaltech/shared';
import { fetchCases, fetchMe, fetchTasks } from '@/lib/api-clients';
import { useAuthStore } from '@/lib/auth-store';
import { Card, Subtitle, StatusChip } from '@/components/ui';

export default function DashboardScreen() {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);

  useEffect(() => {
    if (user === null) {
      fetchMe()
        .then(setUser)
        .catch(() => undefined);
    }
  }, [user, setUser]);

  const cases = useQuery({ queryKey: ['cases'], queryFn: () => fetchCases({ limit: 100 }) });
  const tasks = useQuery({ queryKey: ['tasks', 'active'], queryFn: () => fetchTasks({ status: 'active' }) });

  const list = cases.data ?? [];
  const inProgress = list.filter((c) => c.status === 'in_progress').length;
  const completed = list.filter((c) => c.status === 'completed').length;
  const upcoming = (tasks.data ?? []).filter((t) => !t.isCompleted).slice(0, 5);

  const hour = new Date().getHours();
  const greeting = hour < 6 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';

  return (
    <ScrollView contentContainerClassName="gap-4 pb-8">
      <View className="rounded-2xl bg-olive px-5 py-6">
        <Text className="text-sm text-[#ecf0e4]">
          {new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}
        </Text>
        <Text className="mt-2 text-3xl font-bold tracking-tight text-white">
          {greeting}, {user?.fullName?.split(' ')[0] ?? user?.email ?? ''}!
        </Text>
        <Text className="mt-2 text-sm text-[#f0f2e9]">
          Ваши дела и важные сроки — в одном рабочем пространстве.
        </Text>
      </View>

      {/* Сводка */}
      <View className="flex-row gap-3">
        {[
          { value: list.length, title: 'Всего дел' },
          { value: inProgress, title: 'В производстве' },
          { value: completed, title: 'Завершено' },
        ].map((card) => (
          <Card key={card.title} className="flex-1">
            <Text className="text-2xl font-bold text-ink">{cases.isLoading ? '…' : card.value}</Text>
            <Text className="mt-1 text-xs font-semibold text-muted">{card.title}</Text>
          </Card>
        ))}
      </View>

      {/* Последние дела */}
      <Card>
        <View className="mb-3 flex-row items-center justify-between">
          <Text className="text-lg font-bold text-ink">Последние дела</Text>
          <Pressable onPress={() => router.push('/(tabs)/cases')}>
            <Text className="text-sm font-semibold text-olive">Все дела</Text>
          </Pressable>
        </View>
        {list.length === 0 && <Subtitle>Дел пока нет.</Subtitle>}
        <View className="gap-3">
          {list.slice(0, 4).map((item) => (
            <Pressable key={item.id} onPress={() => router.push(`/cases/${item.id}`)}>
              <View className="rounded-xl bg-canvas p-3">
                <Text className="text-sm font-semibold text-ink" numberOfLines={1}>
                  {item.title}
                </Text>
                <View className="mt-2 flex-row items-center justify-between">
                  <StatusChip
                    label={CASE_STATUS_LABELS[item.status]}
                    tone={
                      item.status === 'new'
                        ? 'new'
                        : item.status === 'in_progress'
                          ? 'progress'
                          : item.status === 'paused'
                            ? 'paused'
                            : 'done'
                    }
                  />
                  <Text className="text-xs text-muted">{formatShortDate(item.createdAt)}</Text>
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      </Card>

      {/* Ближайшие задачи */}
      <Card>
        <View className="mb-3 flex-row items-center justify-between">
          <Text className="text-lg font-bold text-ink">Ближайшие задачи</Text>
          <Pressable onPress={() => router.push('/(tabs)/tasks')}>
            <Text className="text-sm font-semibold text-olive">Все задачи</Text>
          </Pressable>
        </View>
        {upcoming.length === 0 && <Subtitle>Нет запланированных задач.</Subtitle>}
        <View className="gap-2">
          {upcoming.map((task) => (
            <View key={task.id} className="rounded-xl bg-canvas p-3">
              <Text className="text-sm font-semibold text-ink" numberOfLines={1}>
                {task.title}
              </Text>
              <Text className="mt-1 text-xs text-muted">
                {task.dueDate !== null ? formatShortDate(task.dueDate) : 'Без срока'}
                {task.case !== null ? ` · ${task.case.title}` : ''}
              </Text>
            </View>
          ))}
        </View>
      </Card>
    </ScrollView>
  );
}
