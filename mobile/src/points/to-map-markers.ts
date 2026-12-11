import type { MapMarkerData } from '@/components/map/types';

import type { BboxPointRow } from './types';

// Reddedilen noktalar haritaya hiç çıkmaz. Nokta adı olarak description kullanılır
// (sözleşmede ayrı ad alanı yok).
export function toMapMarkers(rows: readonly BboxPointRow[]): MapMarkerData[] {
  const markers: MapMarkerData[] = [];
  for (const row of rows) {
    if (row.status === 'rejected') continue;
    markers.push({
      id: row.id,
      coordinate: { latitude: row.lat, longitude: row.lng },
      title: row.description,
      kind: row.type,
      status: row.status,
    });
  }
  return markers;
}
