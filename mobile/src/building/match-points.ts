import { haversineMeters } from '@/points/distance';
import type { BboxPointRow } from '@/points/types';

type Located = { lat: number; lng: number };

const distance = (a: Located, b: Located) =>
  haversineMeters({ latitude: a.lat, longitude: a.lng }, { latitude: b.lat, longitude: b.lng });

// Onaylı asansör ve engelli WC noktalarını en yakın girişle eşler (bina kimliği sütunu yok).
// `entrances` kampüsteki TÜM girişlerdir; sınırı aşan nokta hiçbir binaya ait sayılmaz.
export function matchPointsToEntrances<
  P extends Located & Pick<BboxPointRow, 'type' | 'status'>,
  E extends Located,
>(points: readonly P[], entrances: readonly E[], maxMeters: number) {
  const matches: { point: P; entrance: E }[] = [];
  for (const point of points) {
    if (point.status !== 'approved') continue;
    if (point.type !== 'elevator' && point.type !== 'accessible_wc') continue;
    let best: { entrance: E; meters: number } | null = null;
    for (const entrance of entrances) {
      const meters = distance(point, entrance);
      if (!best || meters < best.meters) best = { entrance, meters };
    }
    if (best && best.meters <= maxMeters) matches.push({ point, entrance: best.entrance });
  }
  return matches;
}
