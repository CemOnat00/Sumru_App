import { CAMPUS_BBOX } from '@/config/campus';
import { fetchPointDetail, fetchPointsInBbox } from '@/points/api';
import { isUuid } from '@/points/validate';

// Node modülleri tip bildirimi olmadan (yeni bağımlılık eklenmez); jest cwd'si mobile/.
const fs = jest.requireActual<{ readFileSync: (p: string, enc: string) => string }>('fs');

const prev = process.env.EXPO_PUBLIC_DATA_SOURCE;
beforeEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
});
afterEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = prev;
});

function insidePolygon(lng: number, lat: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

describe('fixture modu', () => {
  it('12-16 nokta, 4 türden, onaylı ve beklemede karışık; rejected yok', async () => {
    const rows = await fetchPointsInBbox(CAMPUS_BBOX);
    expect(rows.length).toBeGreaterThanOrEqual(12);
    expect(rows.length).toBeLessThanOrEqual(16);
    expect(new Set(rows.map((r) => r.type)).size).toBe(4);
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(['approved', 'pending']));
    expect(rows.every((r) => isUuid(r.id))).toBe(true);
    expect(rows.every((r) => r.description.endsWith('(örnek veri)'))).toBe(true);
  });

  it('bbox filtresi ve tür filtresi uygulanır', async () => {
    const all = await fetchPointsInBbox(CAMPUS_BBOX);
    const half = { ...CAMPUS_BBOX, maxLng: (CAMPUS_BBOX.minLng + CAMPUS_BBOX.maxLng) / 2 };
    const part = await fetchPointsInBbox(half);
    expect(part.length).toBeGreaterThan(0);
    expect(part.length).toBeLessThan(all.length);
    expect(part.every((r) => r.lng <= half.maxLng)).toBe(true);
    const ramps = await fetchPointsInBbox(CAMPUS_BBOX, ['ramp']);
    expect(ramps.length).toBeGreaterThan(0);
    expect(ramps.every((r) => r.type === 'ramp')).toBe(true);
    expect(await fetchPointsInBbox({ minLng: 0, minLat: 0, maxLng: 1, maxLat: 1 })).toEqual([]);
  });

  it('detay: 0, 1 ve 3 fotoğraflı noktalar var; photo_count tutarlı; bilinmeyen id null', async () => {
    const rows = await fetchPointsInBbox(CAMPUS_BBOX);
    const counts = new Set(rows.map((r) => r.photo_count));
    expect(counts).toEqual(new Set([0, 1, 3]));
    for (const r of rows) {
      const d = await fetchPointDetail(r.id);
      expect(d?.photos).toHaveLength(r.photo_count);
      expect(d?.photos.every((p) => p.storage_path.startsWith('fixture/'))).toBe(true);
    }
    expect(await fetchPointDetail('00000000-0000-4000-8000-0000000000ff')).toBeNull();
  });

  it('tüm noktalar KTÜ Kanuni poligonunun içinde', async () => {
    const file = '../routing/config/ktu_kanuni_polygon.geojson';
    const ring = JSON.parse(fs.readFileSync(file, 'utf8')).features[0].geometry.coordinates[0];
    const rows = await fetchPointsInBbox(CAMPUS_BBOX);
    for (const r of rows) expect(insidePolygon(r.lng, r.lat, ring)).toBe(true);
  });
});
