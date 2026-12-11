import type { MapRegion } from '@/components/map/types';

export interface Bbox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

// Önbellek anahtarı için yuvarlama: 3 ondalık (~110 m). Dışa doğru yuvarlanır, yani görünen alan
// her zaman kapsanır; küçük kaydırmalarda aynı sorgu yeniden kullanılır.
const DECIMALS = 3;
const FACTOR = 10 ** DECIMALS;

export function regionToBbox(region: MapRegion): Bbox {
  return {
    minLng: region.longitude - region.longitudeDelta / 2,
    minLat: region.latitude - region.latitudeDelta / 2,
    maxLng: region.longitude + region.longitudeDelta / 2,
    maxLat: region.latitude + region.latitudeDelta / 2,
  };
}

export function roundBbox(b: Bbox): Bbox {
  const down = (v: number) => Math.floor(v * FACTOR) / FACTOR;
  const up = (v: number) => Math.ceil(v * FACTOR) / FACTOR;
  return {
    minLng: down(b.minLng),
    minLat: down(b.minLat),
    maxLng: up(b.maxLng),
    maxLat: up(b.maxLat),
  };
}

export function bboxKey(b: Bbox): string {
  return [b.minLng, b.minLat, b.maxLng, b.maxLat].map((v) => v.toFixed(DECIMALS)).join(',');
}

export function bboxFromKey(key: string): Bbox {
  const [minLng, minLat, maxLng, maxLat] = key.split(',').map(Number);
  return { minLng, minLat, maxLng, maxLat };
}
