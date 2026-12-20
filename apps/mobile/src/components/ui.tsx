// UI-примитивы мобилки (NativeWind, палитра как у веба).

import type { ReactNode } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps, type ViewProps } from 'react-native';

export function Screen({ children, className, ...rest }: ViewProps & { children: ReactNode }) {
  return (
    <View className={`flex-1 bg-canvas px-4 pt-14 ${className ?? ''}`} {...rest}>
      {children}
    </View>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <View className={`rounded-2xl border border-line bg-paper p-4 ${className ?? ''}`}>
      {children}
    </View>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text className="text-3xl font-bold text-ink">{children}</Text>;
}

export function Subtitle({ children }: { children: ReactNode }) {
  return <Text className="text-sm text-muted">{children}</Text>;
}

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}

export function Button({ title, onPress, variant = 'primary', disabled }: ButtonProps) {
  const base = 'min-h-12 items-center justify-center rounded-xl px-4';
  const styles = {
    primary: 'bg-olive',
    secondary: 'border border-line bg-paper',
    danger: 'bg-[#8c3a2e]',
  } as const;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      className={`${base} ${styles[variant]} ${disabled === true ? 'opacity-50' : ''}`}
    >
      <Text
        className={`text-sm font-semibold ${variant === 'secondary' ? 'text-ink' : 'text-white'}`}
      >
        {title}
      </Text>
    </Pressable>
  );
}

interface FieldProps extends TextInputProps {
  label: string;
  error?: string;
}

export function Field({ label, error, ...rest }: FieldProps) {
  return (
    <View className="mb-4">
      <Text className="mb-1.5 text-sm font-semibold text-ink">{label}</Text>
      <TextInput
        placeholderTextColor="#5e6558"
        className={`min-h-12 rounded-xl border bg-paper px-3.5 py-3 text-sm text-ink ${
          error !== undefined ? 'border-[#b08477]' : 'border-[#c5cabd]'
        }`}
        {...rest}
      />
      {error !== undefined && <Text className="mt-1 text-sm text-[#8c3a2e]">{error}</Text>}
    </View>
  );
}

export function StatusChip({ label, tone }: { label: string; tone: 'new' | 'progress' | 'paused' | 'done' }) {
  const tones = {
    new: 'bg-[#f5ebd6] text-[#674919]',
    progress: 'bg-leaf text-[#385133]',
    paused: 'bg-[#f1e6e1] text-[#70483b]',
    done: 'bg-[#ecece6] text-[#51594e]',
  } as const;
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${tones[tone]}`}>
      <Text className="text-xs font-semibold">{label}</Text>
    </View>
  );
}
