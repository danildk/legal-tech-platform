// Список дел мобилки: карточки со статусами, переход в деталку.

import { ScrollView, Text, View, Pressable, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { CASE_STATUS_LABELS, CASE_TYPE_LABELS } from '@legaltech/shared';
import { fetchCases } from '@/lib/api-clients';
import { Card, StatusChip } from '@/components/ui';

export default function CasesScreen() {
  const cases = useQuery({ queryKey: ['cases'], queryFn: () => fetchCases({ limit: 100 }) });
  const list = cases.data ?? [];

  if (cases.isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#3f5137" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerClassName="gap-3 pb-8">
      <Text className="text-3xl font-bold tracking-tight text-ink">Дела</Text>
      {list.length === 0 && <Card><Text className="text-sm text-muted">Дел пока нет. Создайте первое на веб-версии.</Text></Card>}
      {list.map((item) => (
        <Pressable key={item.id} onPress={() => router.push(`/cases/${item.id}`)}>
          <Card>
            <Text className="text-base font-bold text-ink" numberOfLines={2}>
              {item.title}
            </Text>
            <Text className="mt-1 text-xs text-muted">
              {CASE_TYPE_LABELS[item.type]} · документов: {item._count.documents} · задач: {item._count.tasks}
            </Text>
            <View className="mt-3 flex-row items-center justify-between">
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
              <Text className="text-sm text-olive">Открыть →</Text>
            </View>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}
