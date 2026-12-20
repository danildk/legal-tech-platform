// Тосты (короткие уведомления внизу экрана) — паттерн из Figma-прототипа.

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { Icon } from './Icon';

interface ToastState {
  message: string;
  tone: 'ok' | 'error';
  id: number;
}

const toastStore = create<{ toast: ToastState | null; show: (message: string, tone?: 'ok' | 'error') => void }>(
  (set) => ({
    toast: null,
    show: (message, tone = 'ok') => set({ toast: { message, tone, id: Date.now() } }),
  }),
);

/** Показать тост из любой точки приложения. */
export const showToast = (message: string, tone: 'ok' | 'error' = 'ok'): void => {
  toastStore.getState().show(message, tone);
};

export function Toaster() {
  const toast = toastStore((state) => state.toast);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (toast === null) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (toast === null) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed right-4 bottom-4 left-4 z-50 ml-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 rounded-xl px-4 py-3 text-sm text-white shadow-lg transition-opacity duration-300 ${
        toast.tone === 'error' ? 'bg-[#8c3a2e]' : 'bg-olive'
      } ${visible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
    >
      <Icon name={toast.tone === 'error' ? 'close' : 'check'} size={18} />
      {toast.message}
    </div>
  );
}
