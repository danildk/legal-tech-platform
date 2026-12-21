// Класс утилит в духе shadcn/ui: cn(...) для условных классов.

import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
