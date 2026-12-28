import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useCurrentPositionResult } from '@/location/useCurrentPosition';
import { useForegroundLocationStatus } from '@/location/useForegroundLocationStatus';
import { useProfile } from '@/profile/ProfileProvider';

import { getHerePosition, roundCoord, setHerePosition } from './here-position';
import { useRoute } from './hooks';
import { parseSelection, type RawParams } from './params';
import type { Place } from './places';

// Sonuç ve adım ekranlarının ortak girdisi: parametrelerden seçim, "Bulunduğum yer" için konum
// ve profil. Konum rota akışı boyunca bir kez okunur ve bellekte paylaşılır (here-position.ts);
// adım ekranı sonuç ekranının okuduğu konumu ve önbellekteki rotayı kullanır.
export function useRouteResult() {
  const { t } = useTranslation();
  const params = useLocalSearchParams() as RawParams;
  const { routeProfile } = useProfile();
  const paramsKey = JSON.stringify(params);
  const selection = useMemo(() => parseSelection(JSON.parse(paramsKey) as RawParams), [paramsKey]);
  const isHere = selection.start?.type === 'here';
  const shared = isHere ? getHerePosition() : null;
  const status = useForegroundLocationStatus();
  const position = useCurrentPositionResult(isHere && !shared && status === 'granted');
  const read = position.position;

  useEffect(() => {
    if (isHere && read && !getHerePosition())
      setHerePosition({ lat: read.latitude, lng: read.longitude });
  }, [isHere, read]);

  const here =
    shared ?? (read ? { lat: roundCoord(read.latitude), lng: roundCoord(read.longitude) } : null);
  const hereName = t('route.start.here');
  const startSelection = selection.start;
  const hereLat = here?.lat;
  const hereLng = here?.lng;
  const start: Place | null = useMemo(() => {
    if (!startSelection) return null;
    if (startSelection.type === 'place') return startSelection.place;
    if (hereLat === undefined || hereLng === undefined) return null;
    return {
      id: 'here',
      kind: 'location',
      name: hereName,
      lat: hereLat,
      lng: hereLng,
      buildingCode: null,
    };
  }, [startSelection, hereLat, hereLng, hereName]);

  const locating =
    isHere && !shared && (status === 'pending' || (status === 'granted' && !position.settled));
  const locateFailed = isHere && !locating && !here;

  const query = useRoute({
    start,
    end: selection.destination,
    profile: routeProfile,
  });

  return {
    destination: selection.destination,
    hasSelection: Boolean(selection.destination && selection.start),
    start,
    locating,
    locateFailed,
    query,
    routeProfile,
    locationStatus: status,
    params,
  };
}
