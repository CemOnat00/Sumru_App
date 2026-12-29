import { haversineMeters } from '@/points/distance';

import type { MapCoordinate } from './types';

export interface MarkerSlot {
  /** Grup içindeki sıra (soldan sağa, id'ye göre sabit). */
  index: number;
  size: number;
}

// Birbirine `thresholdM`den yakın noktaları zincirleme gruplar. Yalnızca 2+ üyeli grupların
// üyeleri döner; tek kalan nokta sonuçta yoktur.
export function groupMarkers(
  markers: readonly { id: string; coordinate: MapCoordinate }[],
  thresholdM: number,
): Map<string, MarkerSlot> {
  const slots = new Map<string, MarkerSlot>();
  const left = [...markers];
  while (left.length > 0) {
    const group = left.splice(0, 1);
    for (let i = 0; i < group.length; i++) {
      for (let j = left.length - 1; j >= 0; j--) {
        if (haversineMeters(group[i].coordinate, left[j].coordinate) < thresholdM) {
          group.push(...left.splice(j, 1));
        }
      }
    }
    if (group.length < 2) continue;
    group
      .map((m) => m.id)
      .sort()
      .forEach((id, index) => slots.set(id, { index, size: group.length }));
  }
  return slots;
}
