// Тосты (короткие уведомления внизу экрана) — паттерн из Figma-прототипа.
// Рендерятся через top layer (Popover API): <dialog> модалок живёт в top
// layer и перекрывает любые z-index, поэтому обычный fixed-слой не подходит.
// Фолбэк для браузеров без popover — z-index выше оверлея модалки.

import { useEffect, useRef, useState } from 'react';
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

const supportsPopover = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

export function Toaster() {
  const toast = toastStore((state) => state.toast);
  const [visible, setVisible] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (toast === null) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Popover-хост открываем при каждом рендере с тостом (idempotent).
  useEffect(() => {
    if (supportsPopover && hostRef.current !== null && !hostRef.current.matches(':popover-open')) {
      hostRef.current.showPopover();
    }
  });

  if (toast === null) return null;

  const surface = `flex w-fit max-w-[calc(100vw-2rem)] items-center gap-2 rounded-xl px-4 py-3 text-sm text-white shadow-lg transition-opacity duration-300 ${
    toast.tone === 'error' ? 'bg-[var(--c-danger)]' : 'bg-olive'
  } ${visible ? 'opacity-100' : 'pointer-events-none opacity-0'}`;

  const body = (
    <div key={toast.id} className={surface}>
      <Icon name={toast.tone === 'error' ? 'close' : 'check'} size={18} />
      {toast.message}
    </div>
  );

  if (!supportsPopover) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed right-4 bottom-4 left-4 z-[120] ml-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-2"
      >
        {body}
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      popover="manual"
      role="status"
      aria-live="polite"
      className="top-auto right-4 bottom-4 left-auto m-0 ml-auto flex w-fit flex-col items-end border-0 bg-transparent p-0 opacity-100"
    >
      {body}
    </div>
  );
}
