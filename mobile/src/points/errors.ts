// Postgres `code` + `details`/`message` -> i18n anahtarı (api_contract.md §5).
const CODE_KEYS: Record<string, string> = {
  '42501': 'errors.unauthorized',
  '23514': 'errors.invalidValue',
  '23505': 'errors.alreadyVoted',
  '22023': 'errors.invalidValue',
};

export const ERROR_KEY_NETWORK = 'errors.network';
export const ERROR_KEY_UNKNOWN = 'errors.unknown';
export const ERROR_KEY_NOT_CONFIGURED = 'errors.notConfigured';
export const ERROR_KEY_NEARBY_DUPLICATE = 'points.add.errors.nearbyDuplicate';
export const ERROR_KEY_DAILY_LIMIT = 'points.add.errors.dailyLimitExceeded';
export const ERROR_KEY_OUTSIDE_CAMPUS = 'points.add.errors.outsideCampus';
export const ERROR_KEY_DESCRIPTION_REQUIRED = 'points.add.errors.descriptionRequired';
export const ERROR_KEY_DESCRIPTION_TOO_LONG = 'points.add.errors.descriptionTooLong';
export const ERROR_KEY_MAX_PHOTOS = 'points.add.errors.maxPhotosReached';
export const ERROR_KEY_INVALID_PHOTO = 'points.add.errors.invalidPhoto';
export const ERROR_KEY_SUBMIT_FAILED = 'points.add.errors.submitFailed';
export const ERROR_KEY_PHOTO_TOO_LARGE = 'points.add.errors.photoTooLarge';
export const ERROR_KEY_PHOTO_UNREADABLE = 'points.add.errors.photoUnreadable';

const NETWORK_PATTERN = /Network request failed|Failed to fetch|timed out/i;

interface ErrorLike {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  hint?: unknown;
}

function detailText(e: ErrorLike): string {
  return [e.details, e.message, e.hint]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .join(' ');
}

// Türkçe küçük/büyük harf ve noktalı/noktasız i farkına karşı güvenli karşılaştırma.
function foldTr(text: string): string {
  return text.toLocaleLowerCase('tr-TR').replace(/\u0307/g, '');
}

// Geçiş dönemi: canlı tetikleyici henüz DETAIL vermiyor, yalnızca Türkçe mesaj veriyor.
// Ali'nin `point.error.outside_campus` DETAIL migration'ı canlıya çıkınca kaldırılabilir (TD-32).
const OUTSIDE_CAMPUS_MESSAGE = 'kampüs sınırının dışında';

function isOutsideCampus(e: ErrorLike): boolean {
  if (typeof e.details === 'string' && e.details.includes('point.error.outside_campus')) {
    return true;
  }
  return typeof e.message === 'string' && foldTr(e.message).includes(OUTSIDE_CAMPUS_MESSAGE);
}

// `context: 'create'` nokta ekleme akışıdır: nearby_duplicate dışındaki 23505 oy mesajı olmamalı.
export function pointsErrorKey(error: unknown, context?: 'create'): string {
  const e = (error ?? {}) as ErrorLike;
  const code = typeof e.code === 'string' ? e.code : '';
  const detail = detailText(e);

  if (code === '23505' && detail.includes('point.error.nearby_duplicate')) {
    return ERROR_KEY_NEARBY_DUPLICATE;
  }
  if (code === 'P0001' && detail.includes('point.error.daily_limit_exceeded')) {
    return ERROR_KEY_DAILY_LIMIT;
  }
  if (code === '23514') {
    if (isOutsideCampus(e)) return ERROR_KEY_OUTSIDE_CAMPUS;
    if (detail.includes('point.error.description_required')) return ERROR_KEY_DESCRIPTION_REQUIRED;
    if (detail.includes('point.error.description_too_long')) return ERROR_KEY_DESCRIPTION_TOO_LONG;
    if (detail.includes('photo.error.max_photos_reached')) return ERROR_KEY_MAX_PHOTOS;
    if (
      detail.includes('photo.error.invalid_extension') ||
      detail.includes('photo.error.invalid_folder')
    ) {
      return ERROR_KEY_INVALID_PHOTO;
    }
  }

  if (context === 'create' && code === '23505') return ERROR_KEY_SUBMIT_FAILED;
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

// Nokta ekleme API'si için (create/attach): oy eşlemesine düşmez.
export function toCreateApiError(error: unknown): PointsApiError {
  return error instanceof PointsApiError
    ? error
    : new PointsApiError(pointsErrorKey(error, 'create'));
}

// Ekranda gösterilecek i18n anahtarı (herhangi bir hata değeri için).
export function errorMessageKey(error: unknown): string {
  return error instanceof PointsApiError ? error.i18nKey : pointsErrorKey(error);
}

export function isNetworkError(error: unknown): boolean {
  return errorMessageKey(error) === ERROR_KEY_NETWORK;
}

export function isNearbyDuplicateError(error: unknown): boolean {
  return errorMessageKey(error) === ERROR_KEY_NEARBY_DUPLICATE;
}

// Nokta oluşturuldu ama fotoğraf yükleme/bağlama yarıda kaldı: ekran `pointId`'yi tutar ve
// "Tekrar dene" yalnızca eksik fotoğrafları tamamlar (nokta ikinci kez oluşturulmaz).
export class PartialSubmitError extends PointsApiError {
  readonly pointId: string;
  readonly uploadedPhotoIds: readonly string[];

  constructor(cause: PointsApiError, pointId: string, uploadedPhotoIds: readonly string[]) {
    super(cause.i18nKey);
    this.name = 'PartialSubmitError';
    this.pointId = pointId;
    this.uploadedPhotoIds = uploadedPhotoIds;
  }
}

export function isPartialSubmitError(error: unknown): error is PartialSubmitError {
  return error instanceof PartialSubmitError;
}

// Yerel dosya okunamadı/küçültülemedi: ağ hatası değildir, taslak kaydedilmez.
export function isLocalPhotoError(error: unknown): boolean {
  return errorMessageKey(error) === ERROR_KEY_PHOTO_UNREADABLE;
}
