import type { MapCoordinate, MapEdgePadding, MapRegion } from './types';

// Sığdırmada kenar boşlukları haritanın en çok bu oranını kaplar; kalanı noktalara/rotaya kalır.
const MAX_PADDING_RATIO = 0.5;
// Taban boşluk: büyük haritada en çok, alçak haritada yüksekliğin bu oranı kadar küçülür.
const BASE_PADDING = 56;
const MIN_BASE_PADDING = 16;
const BASE_PADDING_RATIO = 0.12;

export function fitBasePadding(size: { height: number }, mapPadding: MapEdgePadding): number {
  if (size.height <= 0) return BASE_PADDING;
  const usable = size.height - mapPadding.top - mapPadding.bottom;
  const scaled = Math.round(usable * BASE_PADDING_RATIO);
  return Math.min(BASE_PADDING, Math.max(MIN_BASE_PADDING, scaled));
}

export function regionFromBounds(northEast: MapCoordinate, southWest: MapCoordinate): MapRegion {
  let lngDelta = northEast.longitude - southWest.longitude;
  if (lngDelta < 0) lngDelta += 360; // 180. boylamı geçen görünüm
  return {
    latitude: (northEast.latitude + southWest.latitude) / 2,
    longitude: southWest.longitude + lngDelta / 2,
    latitudeDelta: northEast.latitude - southWest.latitude,
    longitudeDelta: lngDelta,
  };
}

export function regionContains(region: MapRegion, c: MapCoordinate): boolean {
  const lngDiff = Math.abs(((c.longitude - region.longitude + 540) % 360) - 180);
  return (
    Math.abs(c.latitude - region.latitude) <= region.latitudeDelta / 2 &&
    lngDiff <= region.longitudeDelta / 2
  );
}

// Koordinatlar `minDelta`dan dar bir alandaysa (tek nokta dahil) alanı genişleten iki köşe ekler:
// sığdırma aşırı yakınlaşmaz.
export function withMinSpan(
  coordinates: readonly MapCoordinate[],
  minDelta: number,
): MapCoordinate[] {
  const lats = coordinates.map((c) => c.latitude);
  const lngs = coordinates.map((c) => c.longitude);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const lng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const half = minDelta / 2;
  return [
    ...coordinates,
    { latitude: lat - half, longitude: lng - half },
    { latitude: lat + half, longitude: lng + half },
  ];
}

// İki karşı kenar boşluğunu, toplamı kullanılabilir boyun MAX_PADDING_RATIO'sunu aşmayacak
// şekilde orantılı küçültür. Boyut henüz ölçülmediyse (0) dokunmaz.
function clampPair(a: number, b: number, available: number): [number, number] {
  const max = available * MAX_PADDING_RATIO;
  if (available <= 0 || a + b <= max) return [a, b];
  return [Math.floor((a * max) / (a + b)), Math.floor((b * max) / (a + b))];
}

export function clampPadding(
  padding: MapEdgePadding,
  size: { width: number; height: number },
  mapPadding: MapEdgePadding,
): MapEdgePadding {
  const height =
    size.height > 0 ? Math.max(1, size.height - mapPadding.top - mapPadding.bottom) : 0;
  const width = size.width > 0 ? Math.max(1, size.width - mapPadding.left - mapPadding.right) : 0;
  const [top, bottom] = clampPair(padding.top, padding.bottom, height);
  const [left, right] = clampPair(padding.left, padding.right, width);
  return { top, right, bottom, left };
}
