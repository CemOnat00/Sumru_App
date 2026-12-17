import type { Place } from './places';

// Rota ekranları arası seçim, expo-router parametreleriyle taşınır (derin bağlantıya ve geri
// dönüşe dayanıklı; global durum yok). Değerler dizge; ayrıştırma geçersizi yok sayar.

export type ParamValue = string | string[] | undefined;
export type RawParams = Record<string, ParamValue>;

// 'here': "Bulunduğum yer" (konum sonuç ekranında okunur; koordinat parametrede taşınmaz).
export type StartSelection = { type: 'here' } | { type: 'place'; place: Place };

export interface RouteSelection {
  destination: Place | null;
  start: StartSelection | null;
}

const first = (v: ParamValue): string | undefined => (Array.isArray(v) ? v[0] : v);

function parseNumber(v: ParamValue, min: number, max: number): number | null {
  const raw = first(v);
  if (raw === undefined || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

const KINDS = ['building', 'entrance', 'poi', 'point'] as const;

function parsePlace(p: RawParams, prefix: 'd' | 's'): Place | null {
  const lat = parseNumber(p[`${prefix}Lat`], -90, 90);
  const lng = parseNumber(p[`${prefix}Lng`], -180, 180);
  const name = first(p[`${prefix}Name`])?.trim();
  if (lat === null || lng === null || !name) return null;
  const rawKind = first(p[`${prefix}Kind`]);
  const kind = (KINDS as readonly string[]).includes(rawKind ?? '')
    ? (rawKind as Place['kind'])
    : 'poi';
  const code = first(p[`${prefix}Code`])?.trim();
  return { id: `${prefix}:${lat},${lng}`, kind, name, lat, lng, buildingCode: code || null };
}

export function placeToParams(place: Place, prefix: 'd' | 's'): Record<string, string> {
  const out: Record<string, string> = {
    [`${prefix}Lat`]: String(place.lat),
    [`${prefix}Lng`]: String(place.lng),
    [`${prefix}Name`]: place.name,
    [`${prefix}Kind`]: place.kind,
  };
  if (place.buildingCode) out[`${prefix}Code`] = place.buildingCode;
  return out;
}

export function startToParams(start: StartSelection): Record<string, string> {
  return start.type === 'here' ? { sHere: '1' } : placeToParams(start.place, 's');
}

export function parseSelection(p: RawParams): RouteSelection {
  const destination = parsePlace(p, 'd');
  const place = parsePlace(p, 's');
  const start: StartSelection | null =
    first(p.sHere) === '1' ? { type: 'here' } : place ? { type: 'place', place } : null;
  return { destination, start };
}

export function destinationParams(selection: RouteSelection): Record<string, string> {
  return selection.destination ? placeToParams(selection.destination, 'd') : {};
}
