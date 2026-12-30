export interface Bbox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

// Önbellek anahtarı için yuvarlama: 3 ondalık (~110 m). Dışa doğru yuvarlanır, yani istenen alan
// her zaman kapsanır.
const DECIMALS = 3;
const FACTOR = 10 ** DECIMALS;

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
