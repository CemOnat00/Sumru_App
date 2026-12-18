import type { MapCoordinate } from '@/components/map/types';

export type NudgeDirection = 'north' | 'south' | 'east' | 'west';

const METERS_PER_DEGREE_LAT = 111_320;

// Koordinatı verilen yönde `meters` metre kaydırır (küçük mesafeler için düzlem yaklaşımı).
export function offsetCoordinate(
  from: MapCoordinate,
  direction: NudgeDirection,
  meters: number,
): MapCoordinate {
  const dLat = meters / METERS_PER_DEGREE_LAT;
  const dLng = meters / (METERS_PER_DEGREE_LAT * Math.cos((from.latitude * Math.PI) / 180));
  switch (direction) {
    case 'north':
      return { latitude: from.latitude + dLat, longitude: from.longitude };
    case 'south':
      return { latitude: from.latitude - dLat, longitude: from.longitude };
    case 'east':
      return { latitude: from.latitude, longitude: from.longitude + dLng };
    case 'west':
      return { latitude: from.latitude, longitude: from.longitude - dLng };
  }
}
