import { haversineMeters } from '@/points/distance';

import alreadyAtDestination from './fixtures/route-already-at-destination.json';
import coordinatesUnnamed from './fixtures/route-coordinates-unnamed.json';
import restrictedLong from './fixtures/route-restricted-long.json';
import standardStairs from './fixtures/route-standard-stairs.json';
import type { RoutePoint, RouteProfile, RouteResponse } from './types';

// Aynı konum eşiği (metre); fixture seçimi için, sunucudaki same_location_tolerance_m ile aynı
// değere (1 m) eşit tutulur.
const SAME_POINT_M = 1;

const clone = (r: unknown): RouteResponse => JSON.parse(JSON.stringify(r)) as RouteResponse;

// Fixture seçimi: aynı nokta -> already_at_destination; hareket_kisitli -> merdivensiz uzun rota;
// standart -> adlı uçlarla merdivenli rota, adsız uçlarla kısa adsız rota. Tüm fixture'lar
// aynı odak binanın erişilebilir girişinde biter (kaynak: focus_buildings json).
export function pickFixtureRoute(
  profile: RouteProfile,
  start: RoutePoint,
  end: RoutePoint,
): RouteResponse {
  const hasNames = Boolean(start.name?.trim() || end.name?.trim());
  let base: unknown;
  const dist = haversineMeters(
    { latitude: start.lat, longitude: start.lng },
    { latitude: end.lat, longitude: end.lng },
  );
  if (dist < SAME_POINT_M) base = alreadyAtDestination;
  else if (profile === 'hareket_kisitli') base = restrictedLong;
  else base = hasNames ? standardStairs : coordinatesUnnamed;
  return { ...clone(base), profile };
}
