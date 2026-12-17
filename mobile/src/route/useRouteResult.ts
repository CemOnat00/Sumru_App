import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useCurrentPositionResult } from '@/location/useCurrentPosition';
import { useForegroundLocationStatus } from '@/location/useForegroundLocationStatus';
import { useProfile } from '@/profile/ProfileProvider';

import { useRoute } from './hooks';
import { parseSelection, type RawParams } from './params';
import type { Place } from './places';

// Sonuç ve adım ekranlarının ortak girdisi: parametrelerden seçim, "Bulunduğum yer" için konum
// ve profil. Konum yalnızca bellekte tutulur (saklanmaz, loglanmaz).
export function useRouteResult() {
  const { t } = useTranslation();
  const params = useLocalSearchParams() as RawParams;
  const { routeProfile } = useProfile();
  const selection = parseSelection(params);
  const isHere = selection.start?.type === 'here';
  const status = useForegroundLocationStatus();
  const position = useCurrentPositionResult(isHere && status === 'granted');

  const hereName = t('route.start.here');
  const start: Place | null = useMemo(() => {
    if (!selection.start) return null;
    if (selection.start.type === 'place') return selection.start.place;
    if (!position.position) return null;
    return {
      id: 'here',
      kind: 'location',
      name: hereName,
      lat: position.position.latitude,
      lng: position.position.longitude,
      buildingCode: null,
    };
  }, [selection.start, position.position, hereName]);

  const locating = isHere && (status === 'pending' || (status === 'granted' && !position.settled));
  const locateFailed = isHere && !locating && (status !== 'granted' || position.position === null);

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
    params,
  };
}
