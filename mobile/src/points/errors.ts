// Postgres `code` -> i18n anahtarı (api_contract.md §5). Aynı kod birden çok kaynaktan gelebilir
// (ör. 23514: kampüs sınırı, CHECK, oy hedefi); yalnızca koddan ayrım yapılamaz, bu yüzden
// 23514 için genel "geçersiz değer" iletisi kullanılır.
const CODE_KEYS: Record<string, string> = {
  '42501': 'errors.unauthorized',
  '23514': 'errors.invalidValue',
  '23505': 'errors.alreadyVoted',
};

export const ERROR_KEY_NETWORK = 'errors.network';
export const ERROR_KEY_UNKNOWN = 'errors.unknown';
export const ERROR_KEY_NOT_CONFIGURED = 'errors.notConfigured';

const NETWORK_PATTERN = /Network request failed|Failed to fetch|timed out/i;

interface ErrorLike {
  code?: unknown;
  message?: unknown;
}

export function pointsErrorKey(error: unknown): string {
  const e = (error ?? {}) as ErrorLike;
  const code = typeof e.code === 'string' ? e.code : '';
  if (code && CODE_KEYS[code]) return CODE_KEYS[code];
  // Ağ hatalarında PostgREST kodu yoktur (supabase-js boş kod + fetch hata iletisi verir).
  const message = typeof e.message === 'string' ? e.message : '';
  if (!code && NETWORK_PATTERN.test(message)) return ERROR_KEY_NETWORK;
  return ERROR_KEY_UNKNOWN;
}

export class PointsApiError extends Error {
  readonly i18nKey: string;
  constructor(i18nKey: string) {
    super(i18nKey);
    this.name = 'PointsApiError';
    this.i18nKey = i18nKey;
  }
}

export function toPointsApiError(error: unknown): PointsApiError {
  return error instanceof PointsApiError ? error : new PointsApiError(pointsErrorKey(error));
}

// Ekranda gösterilecek i18n anahtarı (herhangi bir hata değeri için).
export function errorMessageKey(error: unknown): string {
  return error instanceof PointsApiError ? error.i18nKey : pointsErrorKey(error);
}
