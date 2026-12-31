import { skipToken, useQuery } from '@tanstack/react-query';

import { getDataSource } from '@/config/data-source';

import { calculateRoute, calculateRouteBetweenBuildings } from './api';
import { roundCoord } from './here-position';
import {
  buildingInfoCode,
  fetchPlaces,
  lacksAccessibleEntrance,
  type Place,
  toDestinations,
  toStartPlaces,
} from './places';
import type { RouteProfile, RouteResponse } from './types';

export interface UseRouteInput {
  start: Place | null | undefined;
  end: Place | null | undefined;
  profile: RouteProfile;
}

// Anahtarda koordinat 5 ondalığa yuvarlanır (GPS titreşimi aynı rotayı yeniden yüklemesin).
const placeKey = (p: Place) => [p.buildingCode, roundCoord(p.lat), roundCoord(p.lng), p.name];

const isBuilding = (p: Place) => p.kind === 'building' && Boolean(p.buildingCode);

// Rota sorgusu yalnızca başlangıç ve hedef seçiliyken çalışır. Placeholder yok: yeni rota
// gelene kadar eski rota gösterilmez. Yeniden deneme query-client'ın ağ kuralıyla (en çok 1).
export function useRoute({ start, end, profile }: UseRouteInput) {
  const betweenBuildings = Boolean(start && end && isBuilding(start) && isBuilding(end));
  return useQuery<RouteResponse>({
    queryKey: [
      'route',
      getDataSource(),
      profile,
      betweenBuildings ? 'buildings' : 'coordinates',
      start ? placeKey(start) : null,
      end ? placeKey(end) : null,
    ],
    queryFn:
      start && end
        ? () =>
            betweenBuildings
              ? calculateRouteBetweenBuildings({
                  startCode: start.buildingCode as string,
                  endCode: end.buildingCode as string,
                  profile,
                })
              : calculateRoute({
                  start: { lat: start.lat, lng: start.lng, name: start.name },
                  end: { lat: end.lat, lng: end.lng, name: end.name },
                  profile,
                })
        : skipToken,
  });
}

function usePlaces<T>(select: (data: Awaited<ReturnType<typeof fetchPlaces>>) => T) {
  return useQuery({
    queryKey: ['places', getDataSource()],
    queryFn: fetchPlaces,
    select,
    staleTime: 5 * 60_000,
  });
}

// Profil, bina noktasının hangi girişle (erişilebilir/ana) verileceğini belirler.
export function useDestinations(profile: RouteProfile = 'hareket_kisitli') {
  return usePlaces((d) => toDestinations(d, profile));
}

export function useStartPlaces(profile: RouteProfile = 'hareket_kisitli') {
  return usePlaces((d) => toStartPlaces(d, profile));
}

// Yer verisi yüklenemezse ya da henüz gelmediyse false: rota ekranı etkilenmez.
export function useLacksAccessibleEntrance(destination: Place | null, profile: RouteProfile) {
  const { data } = usePlaces((d) =>
    destination ? lacksAccessibleEntrance(d, destination, profile) : false,
  );
  return data === true;
}

export function useBuildingInfoCode(destination: Place | null) {
  const { data } = usePlaces((d) => d);
  return buildingInfoCode(data, destination);
}

// Bina bilgi sayfası: bina, kampüsteki tüm girişler ve "Buraya rota" için hedef yeri.
export function useBuildingInfo(code: string, profile: RouteProfile) {
  return usePlaces((d) => {
    const building = d.buildings.find((b) => b.code === code);
    if (!building) return null;
    const place = toStartPlaces(d, profile).find(
      (p) => p.kind === 'building' && p.id === building.id,
    ) as Place;
    return { building, place, entrances: d.entrances };
  });
}
