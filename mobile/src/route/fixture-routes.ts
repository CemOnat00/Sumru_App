import { CAMPUS_BBOX } from '@/config/campus';
import { haversineMeters } from '@/points/distance';

import { RouteApiError } from './errors';
import routeErrors from './fixtures/route-errors.json';
import alreadyAtDestination from './fixtures/route-already-at-destination.json';
import coordinatesUnnamed from './fixtures/route-coordinates-unnamed.json';
import fromKut from './fixtures/route-from-kut.json';
import fromOgr from './fixtures/route-from-ogr.json';
import fromRek from './fixtures/route-from-rek.json';
import restrictedLong from './fixtures/route-restricted-long.json';
import standardStairs from './fixtures/route-standard-stairs.json';
import type { RoutePoint, RouteProfile, RouteResponse } from './types';

// Aynı konum eşiği (metre); sunucudaki same_location_tolerance_m ile aynı değer (1 m).
const SAME_POINT_M = 1;
// Seçilen fixture'ın başlangıcı istenen noktadan bundan uzaksa polyline'ın başına istenen nokta
// eklenir; böylece haritadaki çizgi seçilen başlangıçtan başlar.
const START_GAP_M = 10;

const toCoord = (p: { lat: number; lng: number }) => ({ latitude: p.lat, longitude: p.lng });

const inCampus = (p: RoutePoint) =>
  p.lat >= CAMPUS_BBOX.minLat &&
  p.lat <= CAMPUS_BBOX.maxLat &&
  p.lng >= CAMPUS_BBOX.minLng &&
  p.lng <= CAMPUS_BBOX.maxLng;

// route-errors.json'daki koordinat uçlardan birindeyse ve profil listedeyse rota yoktur (C7 demosu).
const isNoRoutePoint = (p: RoutePoint, profile: RouteProfile) =>
  routeErrors.noRoute.some(
    (n) =>
      (n.profiles as string[]).includes(profile) &&
      haversineMeters(toCoord(p), { latitude: n.lat, longitude: n.lng }) < SAME_POINT_M,
  );

const clone = (r: unknown): RouteResponse => JSON.parse(JSON.stringify(r)) as RouteResponse;

// Adayların hepsi aynı odak binanın erişilebilir girişinde biter (kaynak: focus_buildings json).
// Merdivenli rota yalnızca standart profile aittir; hareket_kisitli rotaları merdivensizdir.
const CANDIDATES: { data: unknown; profiles: RouteProfile[] }[] = [
  { data: restrictedLong, profiles: ['hareket_kisitli'] },
  { data: standardStairs, profiles: ['standart'] },
  { data: coordinatesUnnamed, profiles: ['standart'] },
  { data: fromRek, profiles: ['hareket_kisitli', 'standart'] },
  { data: fromKut, profiles: ['hareket_kisitli', 'standart'] },
  { data: fromOgr, profiles: ['hareket_kisitli', 'standart'] },
];

// Fixture seçimi: kampüs dışı -> out_of_campus; route-errors.json noktası -> no_route; aynı nokta -> already_at_destination; aksi halde profile uyan fixture'lar
// arasından başlangıcı istenen başlangıca en yakın olan. Yanıttaki start istenen başlangıçla
// değiştirilir (snap alanları fixture'dan kalır); mesafe START_GAP_M'den büyükse polyline'ın başına
// istenen nokta eklenir (adım konumları ve toplam mesafe fixture'ın kendisinden gelir).
export function pickFixtureRoute(
  profile: RouteProfile,
  start: RoutePoint,
  end: RoutePoint,
): RouteResponse {
  // Sunucu gibi: kampüs sınırı dışındaki uç out_of_campus hatasıdır.
  if (!inCampus(start) || !inCampus(end)) throw new RouteApiError('route.error.out_of_campus');
  if (isNoRoutePoint(start, profile) || isNoRoutePoint(end, profile)) {
    throw new RouteApiError('route.error.no_route');
  }
  if (haversineMeters(toCoord(start), toCoord(end)) < SAME_POINT_M) {
    return { ...clone(alreadyAtDestination), profile };
  }
  let best = CANDIDATES[0].data;
  let bestDist = Infinity;
  for (const c of CANDIDATES) {
    if (!c.profiles.includes(profile)) continue;
    const s = (c.data as RouteResponse).start;
    const d = haversineMeters(toCoord(start), { latitude: s.latitude, longitude: s.longitude });
    if (d < bestDist) {
      best = c.data;
      bestDist = d;
    }
  }
  const route = { ...clone(best), profile };
  route.start = { ...route.start, latitude: start.lat, longitude: start.lng };
  if (bestDist > START_GAP_M) {
    route.polyline = [toCoord(start), ...route.polyline];
    route.summary.polyline_points_count = route.polyline.length;
  }
  return route;
}
