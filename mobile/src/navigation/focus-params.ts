export interface FocusTarget {
  latitude: number;
  longitude: number;
  /** Aynı hedefe yeniden basışı ayırt eder (parametre değişmese de harita yeniden ortalanır). */
  key: string;
}

type Param = string | string[] | undefined;
const first = (v: Param) => (Array.isArray(v) ? v[0] : v);

function parseCoordinate(v: Param, limit: number): number | null {
  const raw = first(v);
  if (typeof raw !== 'string' || raw.trim() === '') return null;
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
    key: [first(params.focusId) ?? '', latitude, longitude, first(params.focusTick) ?? ''].join(
      '|',
    ),
  };
}
