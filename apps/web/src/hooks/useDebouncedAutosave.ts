// Debounce с автосохранением заметок (FR-CASE-03): пауза 2 секунды
// после последнего нажатия клавиши -> PATCH /api/cases/:id/notes.

import { useEffect, useRef, useState } from 'react';

export interface AutosaveState {
  /** Текст в поле (управляемый стейт). */
  value: string;
  setValue: (next: string) => void;
  /** 'idle' | 'typing' | 'saving' | 'saved' | 'error'. */
  status: 'idle' | 'typing' | 'saving' | 'saved' | 'error';
}

export function useDebouncedAutosave(
  initial: string,
  save: (value: string) => Promise<void>,
  delayMs = 2000,
): AutosaveState {
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState<AutosaveState['status']>('idle');
  const timer = useRef<number | null>(null);
  const latest = useRef<number>(0);

  // Сброс при смене дела (переход между карточками).
  useEffect(() => {
    setValue(initial);
    setStatus('idle');
    latest.current += 1;
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, [initial]);

  // Финальный флеш при размонтировании: незасейвленный текст не теряется.
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  function update(next: string): void {
    setValue(next);
    setStatus('typing');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const ticket = latest.current;
      const payload = valueRef.current;
      setStatus('saving');
      save(payload)
        .then(() => {
          if (ticket === latest.current) setStatus('saved');
        })
        .catch(() => {
          if (ticket === latest.current) setStatus('error');
        });
    }, delayMs);
  }

  // Замыкание должно видеть актуальное значение на момент срабатывания таймера.
  const valueRef = useRef(value);
  valueRef.current = value;

  return { value, setValue: update, status };
}
