// Настройки (/settings): только внешний вид приложения — тема,
// акцентная схема, размер и семейство шрифта. Настройки применяются
// сразу и сохраняются в localStorage (theme-store), поэтому переживают
// перезагрузку. Личные данные и организация — на странице /profile.
//
// Акцент: 4 пресета + произвольный цвет с цветового круга
// (input type=color). Кастом красит и фон — переменные генерирует
// theme-store (customAccentVars) для светлой и тёмной темы.

import { useState, type ReactNode } from 'react';
import {
  useAppearanceStore,
  ACCENTS,
  ACCENT_LABELS,
  ACCENT_SWATCHES,
  FONT_FAMILIES,
  FONT_FAMILY_LABELS,
  FONT_SIZES,
  FONT_SIZE_LABELS,
  THEMES,
  isValidHex,
} from '@/lib/theme-store';
import { PageHeading, surfaceClass } from '@/components/shared';

/** Кнопка-переключатель из группы выбора (тема/акцент/размер/шрифт). */
function OptionButton({
  active,
  children,
  onClick,
  ariaLabel,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      className={`min-h-11 rounded-xl border px-4 text-sm font-medium transition-colors ${
        active
          ? 'border-olive bg-leaf text-olive'
          : 'border-line bg-paper hover:bg-leaf'
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export default function SettingsPage() {
  const appearance = useAppearanceStore();
  const isCustom = appearance.accent.startsWith('custom:');
  const customHex = isCustom ? appearance.accent.slice(7) : '#3f5137';
  const [colorInput, setColorInput] = useState(customHex);

  // Живой предпросмотр: круг красит интерфейс сразу при движении; сохранение
  // в store (и localStorage) — по close (закрытию палитры).
  function onColorPick(hex: string): void {
    setColorInput(hex);
    if (isValidHex(hex)) {
      appearance.setAccent(`custom:${hex.toLowerCase()}`);
    }
  }

  return (
    <>
      <PageHeading title="Настройки" />

      <section className={`${surfaceClass} max-w-2xl p-5 sm:p-6`}>
        <h2 className="mb-5 text-lg font-semibold">Внешний вид</h2>
        <div className="grid gap-6">
          <div>
            <h3 className="text-sm text-muted">Тема</h3>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-xs">
              {THEMES.map((theme) => (
                <OptionButton
                  key={theme}
                  active={appearance.theme === theme}
                  ariaLabel={`Тема: ${theme === 'light' ? 'светлая' : 'тёмная'}`}
                  onClick={() => appearance.setTheme(theme)}
                >
                  {theme === 'light' ? 'Светлая' : 'Тёмная'}
                </OptionButton>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm text-muted">Цветовая схема</h3>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ACCENTS.map((accent) => (
                <OptionButton
                  key={accent}
                  active={appearance.accent === accent}
                  ariaLabel={`Цветовая схема: ${ACCENT_LABELS[accent]}`}
                  onClick={() => appearance.setAccent(accent)}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="size-4 shrink-0 rounded-full border border-black/10"
                      style={{ background: ACCENT_SWATCHES[accent] }}
                    />
                    <span className="truncate">{ACCENT_LABELS[accent]}</span>
                  </span>
                </OptionButton>
              ))}
            </div>

            {/* Цветовой круг: произвольный акцент */}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors ${
                  isCustom
                    ? 'border-olive bg-leaf text-olive'
                    : 'border-line bg-paper hover:bg-leaf'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="size-4 shrink-0 rounded-full border border-black/10"
                  style={{ background: colorInput }}
                />
                Свой цвет
                <input
                  type="color"
                  aria-label="Выбрать свой цвет акцента"
                  className="sr-only"
                  value={colorInput}
                  // Живой предпросмотр при движении по палитре:
                  onChange={(e) => onColorPick(e.target.value)}
                />
              </label>
              {isCustom && (
                <code className="rounded-lg bg-canvas px-2 py-1 text-sm">{colorInput}</code>
              )}
            </div>
          </div>

          <div>
            <h3 className="text-sm text-muted">Размер шрифта</h3>
            <div className="mt-2 grid grid-cols-4 gap-2 sm:max-w-xs">
              {FONT_SIZES.map((size) => (
                <OptionButton
                  key={size}
                  active={appearance.fontSize === size}
                  ariaLabel={`Размер шрифта: ${FONT_SIZE_LABELS[size]}`}
                  onClick={() => appearance.setFontSize(size)}
                >
                  {FONT_SIZE_LABELS[size]}
                </OptionButton>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm text-muted">Шрифт интерфейса</h3>
            <div className="mt-2 grid gap-2 sm:max-w-sm">
              {FONT_FAMILIES.map((family) => (
                <OptionButton
                  key={family}
                  active={appearance.fontFamily === family}
                  ariaLabel={`Шрифт: ${FONT_FAMILY_LABELS[family]}`}
                  onClick={() => appearance.setFontFamily(family)}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span>{FONT_FAMILY_LABELS[family]}</span>
                    <span className="text-xs text-muted">Aa</span>
                  </span>
                </OptionButton>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
