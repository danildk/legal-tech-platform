// Модальное окно — перенос Figma-прототипа на <dialog> с a11y
// (фокус-ловушка встроена в браузерный showModal).

import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import { iconButtonClass } from './primitives';

interface ModalProps {
  title: string;
  close: () => void;
  children: ReactNode;
}

export function Modal({ title, close, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-line bg-paper p-0 text-ink shadow-xl backdrop:bg-[var(--c-overlay)]"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="dialog-title" className="text-xl font-semibold">
            {title}
          </h2>
          <button aria-label="Закрыть окно" className={iconButtonClass} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
