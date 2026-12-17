export const MIN_PASSWORD_LENGTH = 6;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim();
}

export function validateEmail(raw: string): string | null {
  const email = normalizeEmail(raw);
  if (!EMAIL_PATTERN.test(email)) return 'auth.validation.emailInvalid';
  return null;
}

export function validateSignInPassword(password: string): string | null {
  if (password.length === 0) return 'auth.validation.passwordRequired';
  return null;
}

export function validateNewPassword(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return 'auth.validation.passwordTooShort';
  return null;
}

export function validateConfirmPassword(password: string, confirm: string): string | null {
  if (confirm.length === 0 || confirm !== password) return 'auth.validation.passwordMismatch';
  return null;
}
