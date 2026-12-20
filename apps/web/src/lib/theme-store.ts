// Внешний вид приложения: тема, акцент, размер и семейство шрифта.
// Сохраняется в localStorage и применяется атрибутами на <html>
// (см. index.css: [data-theme], [data-accent], [data-font-size],
// [data-font-family]).
//
// Акцент — один из четырёх пресетов (olive/sea/plum/graphite) или
// произвольный цвет с цветового круга: хранится как 'custom:<hex>'.
// Кастомный акцент генерирует в JS всю палитру переменных (--c-canvas,
// --c-paper, --c-accent, …) через HSL-производные — фон тоже
// подкрашивается под выбранный цвет, как у пресетов в CSS.

import { create } from 'zustand';

export const THEMES = ['light', 'dark'] as const;
export type ThemeName = (typeof THEMES)[number];

export const ACCENTS = ['olive', 'sea', 'plum', 'graphite'] as const;
export type PresetAccentName = (typeof ACCENTS)[number];

/** 'olive' | 'sea' | … | 'custom:<hex>' — фильтруется в isValidAccent. */
export type AccentName = PresetAccentName | string;

export const ACCENT_LABELS: Record<PresetAccentName, string> = {
  olive: 'Оливковая',
  sea: 'Морская',
  plum: 'Сливовая',
  graphite: 'Графитовая',
};

/** Статические свотчи для превью в настройках (не зависят от активной темы). */
export const ACCENT_SWATCHES: Record<PresetAccentName, string> = {
  olive: '#3f5137',
  sea: '#2f5d6b',
  plum: '#584a70',
  graphite: '#3d4348',
};

export const FONT_SIZES = ['s', 'm', 'l', 'xl'] as const;
export type FontSize = (typeof FONT_SIZES)[number];

export const FONT_SIZE_LABELS: Record<FontSize, string> = {
  s: 'S',
  m: 'M',
  l: 'L',
  xl: 'XL',
};

export const FONT_FAMILIES = ['golos', 'roboto', 'plex', 'serif'] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

export const FONT_FAMILY_LABELS: Record<FontFamily, string> = {
  golos: 'Golos Text + Lora',
  roboto: 'Roboto',
  plex: 'IBM Plex Sans',
  serif: 'PT Serif (заголовки)',
};

/* --- Цветовая математика для кастомного акцента ------------------------- */

interface Rgb {
  r: number;
  g: number;
  b: number;
}
interface Hsl {
  h: number;
  s: number;
  l: number;
}

function hexToRgb(hex: string): Rgb {
  const value = hex.replace('#', '');
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }: Rgb): string {
  const part = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return { h: h * 360, s, l };
}

function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = l * 255;
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number): number => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return { r: channel(hn + 1 / 3) * 255, g: channel(hn) * 255, b: channel(hn - 1 / 3) * 255 };
}

function shift(hex: string, dh: number, ds: number, dl: number): string {
  const hsl = rgbToHsl(hexToRgb(hex));
  return rgbToHex(
    hslToRgb({
      h: hsl.h + dh,
      s: Math.min(1, Math.max(0, hsl.s + ds)),
      l: Math.min(1, Math.max(0, hsl.l + dl)),
    }),
  );
}

/** Пресетные свотчи заданы для светлой темы; тёмная — осветление базового. */
export function accentSwatchOf(accent: AccentName, theme: ThemeName): string {
  if (accent.startsWith('custom:')) {
    const hex = accent.slice(7);
    return theme === 'dark' ? shift(hex, 0, -0.06, 0.28) : hex;
  }
  return ACCENT_SWATCHES[accent as PresetAccentName];
}

/**
 * Полный набор CSS-переменных кастомного акцента для темы.
 * Производные повторяют логику пресетов из index.css: фон слегка
 * тинтнут в цвет, бумага светлее фона, hover темнее, тёмная тема
 * глубже и с меньшей насыщенностью.
 */
export function customAccentVars(hex: string, theme: ThemeName): Record<string, string> {
  if (theme === 'dark') {
    // Тёмная тема: фон — глубокая «тёмная бумага» с тинтом акцента
    // (L зажат в 4–12% независимо от яркости исходного цвета), paper
    // чуть светлее, hover ещё на шаг выше — иерархия как у пресетов.
    const base = shift(hex, 0, -0.05, 0); // приглушить насыщенность
    const l = rgbToHsl(hexToRgb(hex)).l;
    const canvasL = Math.min(0.12, Math.max(0.04, l - 0.36));
    return {
      '--c-canvas': rgbToHex(hslToRgb({ ...rgbToHsl(hexToRgb(base)), l: canvasL })),
      '--c-paper': rgbToHex(hslToRgb({ ...rgbToHsl(hexToRgb(base)), l: canvasL + 0.06 })),
      '--c-hover': rgbToHex(hslToRgb({ ...rgbToHsl(hexToRgb(base)), l: canvasL + 0.1 })),
      '--c-line': rgbToHex(hslToRgb({ ...rgbToHsl(hexToRgb(base)), l: canvasL + 0.16 })),
      '--c-bubble-in': rgbToHex(hslToRgb({ ...rgbToHsl(hexToRgb(base)), l: canvasL + 0.1 })),
      '--c-accent': shift(hex, 0, -0.06, 0.28),
      '--c-accent-soft': rgbToHex(hslToRgb({ ...rgbToHsl(hexToRgb(base)), l: canvasL + 0.1 })),
      '--c-accent-deep': shift(hex, 0, -0.06, 0.22),
      '--c-accent-ink': shift(hex, 0, -0.02, 0.4),
      '--c-accent-tint': rgbToHex(hslToRgb({ ...rgbToHsl(hexToRgb(base)), l: canvasL + 0.14 })),
    };
  }
  // Светлая тема: лёгкий тинт акцента в фоне. L фона задаём АБСОЛЮТНО
  // (96/99%), а не сдвигом от яркости базового цвета — иначе яркие
  // исходники дают белый фон без тинта. Hue и пониженная насыщенность
  // берутся от акцента, поэтому тинт всегда ощущается.
  const hsl = rgbToHsl(hexToRgb(hex));
  const ch = (dl: number, ds = -0.24): string =>
    rgbToHex(hslToRgb({ h: hsl.h, s: Math.max(0.08, hsl.s + ds), l: dl }));
  return {
    '--c-canvas': ch(0.955),
    '--c-paper': ch(0.985, -0.3),
    '--c-hover': ch(0.92),
    '--c-line': ch(0.87, -0.18),
    '--c-bubble-in': ch(0.93, -0.2),
    '--c-accent': hex,
    '--c-accent-soft': ch(0.93, -0.2),
    '--c-accent-deep': shift(hex, 0, 0, -0.06),
    '--c-accent-ink': shift(hex, 0, 0, -0.03),
    '--c-accent-tint': ch(0.9, -0.16),
  };
}

/* --- Хранилище -------------------------------------------------------------- */

interface AppearanceState {
  theme: ThemeName;
  accent: AccentName;
  fontSize: FontSize;
  fontFamily: FontFamily;
  setTheme: (theme: ThemeName) => void;
  setAccent: (accent: AccentName) => void;
  setFontSize: (size: FontSize) => void;
  setFontFamily: (family: FontFamily) => void;
}

const STORAGE_KEY = 'practice.appearance';

interface StoredAppearance {
  theme: ThemeName;
  accent: AccentName;
  fontSize: FontSize;
  fontFamily: FontFamily;
}

export function isValidHex(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex);
}

/** 'olive'/'sea'/… или 'custom:#aabbcc'. */
export function isValidAccent(value: unknown): value is AccentName {
  if (typeof value !== 'string') return false;
  if ((ACCENTS as readonly string[]).includes(value)) return true;
  return value.startsWith('custom:') && isValidHex(value.slice(7));
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function readStored(): StoredAppearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        const p = parsed as Record<string, unknown>;
        return {
          theme: pick(p.theme, THEMES, 'light'),
          accent: isValidAccent(p.accent) ? p.accent : 'olive',
          fontSize: pick(p.fontSize, FONT_SIZES, 'm'),
          fontFamily: pick(p.fontFamily, FONT_FAMILIES, 'golos'),
        };
      }
    }
  } catch {
    // Повреждённый localStorage игнорируем — дефолты ниже.
  }
  return { theme: 'light', accent: 'olive', fontSize: 'm', fontFamily: 'golos' };
}

/** Инлайн-переменные кастомного акцента; пресеты живут в index.css. */
function applyCustomAccent(state: StoredAppearance): void {
  const root = document.documentElement;
  for (const key of Object.keys(customAccentVars('#000000', 'light'))) {
    root.style.removeProperty(key);
  }
  if (state.accent.startsWith('custom:')) {
    const vars = customAccentVars(state.accent.slice(7), state.theme);
    for (const [key, value] of Object.entries(vars)) {
      root.style.setProperty(key, value);
    }
  }
}

/** Пишет атрибуты на <html> и сохраняет выбор в localStorage. */
export function applyAppearance(state: StoredAppearance): void {
  const root = document.documentElement;
  root.dataset.theme = state.theme;
  // Атрибут data-accent у кастома нейтральный, чтобы не зацепить CSS-пресет
  root.dataset.accent = state.accent.startsWith('custom:') ? 'custom' : state.accent;
  root.dataset.fontSize = state.fontSize;
  root.dataset.fontFamily = state.fontFamily;
  applyCustomAccent(state);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // localStorage недоступен (приватный режим) — настройки живут до перезагрузки.
  }
}

/** Применить сохранённые настройки до первого рендера (без мигания). */
export function initAppearance(): void {
  applyAppearance(readStored());
}

const initial = typeof document === 'undefined' ? { theme: 'light', accent: 'olive', fontSize: 'm', fontFamily: 'golos' } as StoredAppearance : readStored();
applyAppearance(initial);

export const useAppearanceStore = create<AppearanceState>((set, get) => ({
  ...initial,
  setTheme: (theme) => {
    set({ theme });
    applyAppearance({ ...get(), theme });
  },
  setAccent: (accent) => {
    set({ accent });
    applyAppearance({ ...get(), accent });
  },
  setFontSize: (fontSize) => {
    set({ fontSize });
    applyAppearance({ ...get(), fontSize });
  },
  setFontFamily: (fontFamily) => {
    set({ fontFamily });
    applyAppearance({ ...get(), fontFamily });
  },
}));
