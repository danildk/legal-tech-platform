// Кнопки и поля ввода — стили перенесены из Figma-прототипа,
// API — в духе shadcn/ui (variant/size).

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from './Icon';

// --- Button -------------------------------------------------------------------

const buttonBase =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed';

const buttonVariants = {
  primary: `${buttonBase} bg-olive text-white hover:bg-[var(--c-accent-deep)] disabled:bg-leaf disabled:text-[var(--c-muted)]`,
  secondary: `${buttonBase} border border-line bg-paper hover:bg-leaf`,
  ghost: `${buttonBase} hover:bg-leaf`,
  danger: `${buttonBase} bg-[var(--c-danger)] text-white hover:bg-[var(--c-danger-deep)]`,
} as const;

export type ButtonVariant = keyof typeof buttonVariants;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  icon?: IconName;
}

export function Button({ variant = 'primary', icon, className, children, type, ...rest }: ButtonProps) {
  return (
    <button type={type ?? 'button'} className={cn(buttonVariants[variant], className)} {...rest}>
      {icon !== undefined && <Icon name={icon} size={18} />}
      {children}
    </button>
  );
}

export const iconButtonClass =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-leaf';

// --- Field ----------------------------------------------------------------------

const fieldClass =
  'min-h-12 w-full rounded-xl border border-[var(--c-line-strong)] bg-paper px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus-visible:outline-olive aria-[invalid=true]:border-[var(--c-danger)]';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function Input({ invalid, className, ...rest }: InputProps) {
  return <input aria-invalid={invalid === true ? true : undefined} className={cn(fieldClass, className)} {...rest} />;
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export function Textarea({ invalid, className, ...rest }: TextareaProps) {
  return (
    <textarea
      aria-invalid={invalid === true ? true : undefined}
      className={cn(fieldClass, 'min-h-32 resize-y font-normal', className)}
      {...rest}
    />
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export function Select({ invalid, className, children, ...rest }: SelectProps) {
  return (
    <select
      aria-invalid={invalid === true ? true : undefined}
      className={cn(fieldClass, 'appearance-none pr-9', className)}
      {...rest}
    >
      {children}
    </select>
  );
}

// --- FormField ----------------------------------------------------------------------

interface FormFieldProps {
  title: string;
  htmlFor?: string;
  error?: string;
  children: ReactNode;
}

export function FormField({ title, htmlFor, error, children }: FormFieldProps) {
  return (
    <label className="grid gap-2 text-sm font-medium" htmlFor={htmlFor}>
      {title}
      {children}
      {error !== undefined && (
        <p role="alert" className="text-sm font-normal text-[var(--c-danger)]">
          {error}
        </p>
      )}
    </label>
  );
}

export const linkClass =
  'inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-olive hover:underline';
