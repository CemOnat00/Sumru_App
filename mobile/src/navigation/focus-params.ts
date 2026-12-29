export interface FocusTarget {
  latitude: number;
  longitude: number;
  /** Odaklanan noktanın id'si (parametre yoksa undefined). */
  focusId?: string;
  /** Aynı hedefe yeniden basışı ayırt eder (parametre değişmese de harita yeniden ortalanır). */
  key: string;
}

type Param = string | string[] | undefined;
const first = (v: Param) => (Array.isArray(v) ? v[0] : v);

// Yalnızca ondalık yazım: "0x10", "1e1", boşluk ve işaretli artı reddedilir.
const DECIMAL = /^-?\d+(\.\d+)?$/;

function parseCoordinate(v: Param, limit: number): number | null {
  const raw = first(v);
  if (typeof raw !== 'string' || !DECIMAL.test(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

// Haritayı noktaya ortalama parametreleri (detay -> ana ekran). Geçersiz/eksik değer yok sayılır.
export function parseFocusParams(params: {
  focusLat?: Param;
  focusLng?: Param;
  focusId?: Param;
  focusTick?: Param;
}): FocusTarget | null {
  const latitude = parseCoordinate(params.focusLat, 90);
  const longitude = parseCoordinate(params.focusLng, 180);
  if (latitude === null || longitude === null) return null;
  return {
    latitude,
    longitude,
    focusId: first(params.focusId) || undefined,
    key: [first(params.focusId) ?? '', latitude, longitude, first(params.focusTick) ?? ''].join(
      '|',
    ),
  };
}
