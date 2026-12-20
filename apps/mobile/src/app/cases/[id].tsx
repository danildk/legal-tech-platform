// Деталка дела мобилки: заметки с автосохранением (debounce 2 с),
// смена статуса. Стек-роут: /cases/[id].

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View, Pressable, TextInput } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CASE_STATUSES, CASE_STATUS_LABELS, CASE_TYPE_LABELS, formatDate } from '@legaltech/shared';
import type { CaseStatus } from '@legaltech/shared';
import { changeCaseStatus, fetchCase, saveCaseNotes } from '@/lib/api-clients';
import { Card, StatusChip } from '@/components/ui';

export default function CaseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const caseId = typeof id === 'string' ? id : '';
  const queryClient = useQueryClient();

  const caseQuery = useQuery({ queryKey: ['case', caseId], queryFn: () => fetchCase(caseId) });

  // Заметки: локальный стейт + debounce-сохранение (FR-CASE-03).
  const [notes, setNotes] = useState<string>('');
  const [saveState, setSaveState] = useState<'idle' | 'typing' | 'saving' | 'saved' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(notes);
  latest.current = notes;

  useEffect(() => {
    if (caseQuery.data !== undefined) {
      setNotes(caseQuery.data.notes ?? '');
    }
  }, [caseQuery.data]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const saveNotes = useCallback(
    async (value: string) => {
      setSaveState('saving');
      try {
        await saveCaseNotes(caseId, value);
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    },
    [caseId],
  );

  function onNotesChange(value: string): void {
    setNotes(value);
    setSaveState('typing');
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void saveNotes(latest.current);
    }, 2000);
  }

  const status = useMutation({
    mutationFn: (next: CaseStatus) => changeCaseStatus(caseId, next),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['case', caseId] });
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
    },
  });

  if (caseQuery.isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#3f5137" />
      </View>
    );
  }

  const item = caseQuery.data;
  if (item === undefined) {
    return (
      <View className="flex-1 items-center justify-center gap-3 px-6">
        <Text className="text-base font-semibold text-ink">Дело не найдено</Text>
        <Pressable onPress={() => router.back()}>
          <Text className="text-sm font-semibold text-olive">Назад</Text>
        </Pressable>
      </View>
    );
  }

  const saveLabels: Record<typeof saveState, string> = {
    idle: 'Сохраняется автоматически',
    typing: 'Сохраняем…',
    saving: 'Сохраняем…',
    saved: 'Сохранено',
    error: 'Ошибка сохранения',
  };

  return (
    <ScrollView contentContainerClassName="gap-4 px-4 pt-14 pb-8">
      <Pressable onPress={() => router.back()}>
        <Text className="text-sm font-semibold text-olive">← К списку дел</Text>
      </Pressable>

      <Text className="text-2xl font-bold tracking-tight text-ink">{item.title}</Text>
      <Text className="-mt-2 text-xs text-muted">
        {CASE_TYPE_LABELS[item.type]} дело · создано {formatDate(item.createdAt)}
      </Text>

      {/* Статус */}
      <Card>
        <Text className="mb-2 text-sm text-muted">Статус</Text>
        <View className="flex-row flex-wrap gap-2">
          {CASE_STATUSES.map((value) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              onPress={() => status.mutate(value)}
              disabled={status.isPending}
              className={`min-h-9 items-center justify-center rounded-full px-3 ${item.status === value ? 'bg-olive' : 'border border-line bg-canvas'}`}
            >
              <Text className={`text-xs font-semibold ${item.status === value ? 'text-white' : 'text-ink'}`}>
                {CASE_STATUS_LABELS[value]}
              </Text>
            </Pressable>
          ))}
        </View>
        <View className="mt-3">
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
        </View>
      </Card>

      {/* Заметки */}
      <Card>
        <View className="mb-2 flex-row items-center justify-between">
          <Text className="text-lg font-bold text-ink">Заметки</Text>
          <Text className={`text-xs ${saveState === 'error' ? 'text-[#8c3a2e]' : 'text-muted'}`}>
            {saveLabels[saveState]}
          </Text>
        </View>
        <TextInput
          multiline
          placeholderTextColor="#5e6558"
          placeholder="Запишите важные детали"
          value={notes}
          onChangeText={onNotesChange}
          className="min-h-32 rounded-xl border border-[#c5cabd] bg-paper p-3 text-sm text-ink"
        />
      </Card>
    </ScrollView>
  );
}
