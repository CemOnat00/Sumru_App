import type { MapCoordinate, MapEdgePadding, MapRegion } from './types';

// Sığdırmada kenar boşlukları haritanın en çok bu oranını kaplar; kalanı noktalara/rotaya kalır.
const MAX_PADDING_RATIO = 0.5;
// Gruplu işaretçi varken yan boşlukların üst sınırı: kaydırılan işaretçiler ekranda kalsın.
const MAX_GROUPED_SIDE_RATIO = 0.75;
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

// İki karşı kenar boşluğunu, toplamı `max`ı aşmayacak şekilde orantılı küçültür.
function clampPair(a: number, b: number, max: number): [number, number] {
  if (a + b <= max) return [a, b];
  return [Math.floor((a * max) / (a + b)), Math.floor((b * max) / (a + b))];
}

// `sideReserve`: iki yana da eklenen, koordinatın dışına taşan çizim payı (gruplu işaretçiler).
// Sınır aşılırsa önce diğer yan boşluklar küçülür, pay korunur.
export function clampPadding(
  padding: MapEdgePadding,
  size: { width: number; height: number },
  mapPadding: MapEdgePadding,
  sideReserve = 0,
): MapEdgePadding {
  // Boyut henüz ölçülmediyse (0) sınır uygulanmaz.
  const height =
    size.height > 0 ? Math.max(1, size.height - mapPadding.top - mapPadding.bottom) : Infinity;
  const width =
    size.width > 0 ? Math.max(1, size.width - mapPadding.left - mapPadding.right) : Infinity;
  const [top, bottom] = clampPair(padding.top, padding.bottom, height * MAX_PADDING_RATIO);
  const sideMax = width * (sideReserve > 0 ? MAX_GROUPED_SIDE_RATIO : MAX_PADDING_RATIO);
  const reserve = Math.min(sideReserve, Math.floor(sideMax / 2));
  const [left, right] = clampPair(padding.left, padding.right, sideMax - 2 * reserve);
  return { top, right: right + reserve, bottom, left: left + reserve };
}
