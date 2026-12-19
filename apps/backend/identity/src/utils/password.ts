// Утилиты паролей: bcrypt (salt rounds = 12), проверка сложности.
// FR-AUTH-08: минимум 8 символов, буквы + цифры.

import bcrypt from 'bcrypt';

export const BCRYPT_SALT_ROUNDS = 12;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_SALT_ROUNDS);
}

export function comparePasswords(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Минимум 8 символов, минимум одна буква и минимум одна цифра (FR-AUTH-08). */
export function isPasswordStrong(plain: string): boolean {
  return plain.length >= 8 && /[a-zA-Zа-яА-ЯёЁ]/.test(plain) && /\d/.test(plain);
}
