import type { TFunction } from 'i18next';

import i18n from '@/i18n';

import type { MapCoordinate } from '@/components/map/types';

const EARTH_RADIUS_M = 6_371_000;
const KM_THRESHOLD_M = 1000;

const rad = (deg: number) => (deg * Math.PI) / 180;

// İki koordinat arası büyük daire uzaklığı (metre), haversine.
export function haversineMeters(a: MapCoordinate, b: MapCoordinate): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Ondalık ayırıcı dile göre ("39,2").
export function formatNumber(value: number): string {
  return new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value);
}

// Önce metreye yuvarlanır; 1000 m'ye yuvarlananlar ve üstü 1 ondalıklı km, altı tam metre. a11y: "X metre" / "X kilometre" (kısaltmasız).
export function formatDistance(meters: number, t: TFunction, a11y = false): string {
  const suffix = a11y ? 'A11y' : '';
  const rounded = Math.round(meters);
  if (rounded >= KM_THRESHOLD_M) {
    const km = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(
      meters / 1000,
    );
    return t(`points.distance.km${suffix}`, { km });
  }
  return t(`points.distance.meters${suffix}`, { meters: rounded });
}
