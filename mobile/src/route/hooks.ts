import { useQuery } from '@tanstack/react-query';

import { getDataSource } from '@/config/data-source';

import { calculateRoute, calculateRouteBetweenBuildings } from './api';
import { fetchPlaces, type Place, toDestinations, toStartPlaces } from './places';
import type { RouteProfile, RouteResponse } from './types';

export interface UseRouteInput {
  start: Place | null | undefined;
  end: Place | null | undefined;
  profile: RouteProfile;
}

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
      start ? [start.buildingCode, start.lat, start.lng] : null,
      end ? [end.buildingCode, end.lat, end.lng] : null,
    ],
    queryFn: () => {
      const s = start as Place;
      const e = end as Place;
      return betweenBuildings
        ? calculateRouteBetweenBuildings({
            startCode: s.buildingCode as string,
            endCode: e.buildingCode as string,
            profile,
          })
        : calculateRoute({
            start: { lat: s.lat, lng: s.lng, name: s.name },
            end: { lat: e.lat, lng: e.lng, name: e.name },
            profile,
          });
    },
    enabled: Boolean(start && end),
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

export function useDestinations() {
  return usePlaces(toDestinations);
}

export function useStartPlaces() {
  return usePlaces(toStartPlaces);
}
