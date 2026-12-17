import { ERROR_KEY_NETWORK, PointsApiError, pointsErrorKey } from '@/points/errors';

import { ROUTE_ERROR_KEYS } from './types';

export const ROUTE_ERROR_GENERIC = 'route.error.generic';
export const ROUTE_ERROR_NOT_CONFIGURED = 'route.error.notConfigured';

// RouteApiError, PointsApiError'dan türer: query-client yeniden deneme kuralı (yalnızca ağ hatası,
// en çok 1 kez) ve errorMessageKey aynen çalışır.
export class RouteApiError extends PointsApiError {
  constructor(i18nKey: string) {
    super(i18nKey);
    this.name = 'RouteApiError';
  }
}

export function notConfiguredRouteError(): RouteApiError {
  // errors.notConfigured metni "noktalar" der; rota için kendi anahtarı kullanılır.
  return new RouteApiError(ROUTE_ERROR_NOT_CONFIGURED);
}

interface ErrorLike {
  code?: unknown;
  details?: unknown;
  message?: unknown;
}

// DETAIL gelmezse SQLSTATE yedeği: P0002 (kayıt yok) -> no_route; 22023 -> genel hata.
const CODE_FALLBACK: Record<string, string> = {
  P0002: 'route.error.no_route',
  '22023': ROUTE_ERROR_GENERIC,
};

const ROUTE_ERROR_PATTERN = /route\.error\.[a-z_]+/;

// Supabase hatası -> i18n anahtarı: DETAIL'deki route.error.* -> aynı anahtar; ağ hatası ->
// errors.network (mevcut desen); diğerleri -> route.error.generic.
export function routeErrorKey(error: unknown): string {
  if (error instanceof PointsApiError) return error.i18nKey;
  const e = (error ?? {}) as ErrorLike;
  const details = typeof e.details === 'string' ? e.details : '';
  const found = ROUTE_ERROR_PATTERN.exec(details)?.[0];
  if (found && (ROUTE_ERROR_KEYS as readonly string[]).includes(found)) return found;
  if (pointsErrorKey(error) === ERROR_KEY_NETWORK) return ERROR_KEY_NETWORK;
  const code = typeof e.code === 'string' ? e.code : '';
  return CODE_FALLBACK[code] ?? ROUTE_ERROR_GENERIC;
}

export function toRouteApiError(error: unknown): RouteApiError {
  return error instanceof RouteApiError ? error : new RouteApiError(routeErrorKey(error));
}

// Aynı girdiyle tekrar denemenin sonuç değiştirmediği kalıcı hatalar: "Tekrar dene" yerine
// başlangıcı ya da hedefi değiştirme yolu sunulur. Ağ hatası ve genel hata geçici sayılır.
const PERMANENT_ERROR_KEYS: readonly string[] = [
  'route.error.invalid_profile',
  'route.error.invalid_coordinates',
  'route.error.out_of_campus',
  'route.error.too_far_from_path',
  'route.error.no_route',
  'route.error.building_not_found',
  'route.error.poi_not_found',
];

export const isPermanentRouteError = (key: string): boolean => PERMANENT_ERROR_KEYS.includes(key);
