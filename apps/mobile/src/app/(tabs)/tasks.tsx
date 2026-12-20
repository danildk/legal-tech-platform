// Задачи мобилки: список с отметкой выполнения.

import { Text, View, Pressable, ActivityIndicator, ScrollView } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime } from '@legaltech/shared';
import { fetchTasks, toggleTask } from '@/lib/api-clients';
import { Card } from '@/components/ui';

export default function TasksScreen() {
  const queryClient = useQueryClient();
  const tasks = useQuery({ queryKey: ['tasks', 'all'], queryFn: () => fetchTasks() });

  const toggle = useMutation({
    mutationFn: (payload: { id: string; isCompleted: boolean }) =>
      toggleTask(payload.id, payload.isCompleted),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['tasks'] }),
  });

  const list = tasks.data ?? [];

  if (tasks.isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#3f5137" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerClassName="gap-3 pb-8">
      <Text className="text-3xl font-bold tracking-tight text-ink">Задачи</Text>
      {list.length === 0 && (
        <Card>
          <Text className="text-sm text-muted">Задач нет. Создайте первую на веб-версии.</Text>
        </Card>
      )}
      {list.map((task) => (
        <Card key={task.id}>
          <Pressable
            accessibilityRole="button"
            className="flex-row items-start gap-3"
            onPress={() => toggle.mutate({ id: task.id, isCompleted: !task.isCompleted })}
          >
            <View
              className={`size-8 items-center justify-center rounded-lg ${
                task.isCompleted ? 'bg-olive' : 'border border-[#c5cabd] bg-paper'
              }`}
            >
              {task.isCompleted && <Text className="text-sm text-white">✓</Text>}
            </View>
            <View className="min-w-0 flex-1">
              <Text className={`text-sm font-semibold ${task.isCompleted ? 'text-muted line-through' : 'text-ink'}`}>
                {task.title}
              </Text>
              <Text className="mt-1 text-xs text-muted">
                {task.dueDate !== null ? formatDateTime(task.dueDate) : 'Без срока'}
                {task.case !== null ? ` · ${task.case.title}` : ''}
              </Text>
            </View>
          </Pressable>
        </Card>
      ))}
    </ScrollView>
  );
}
