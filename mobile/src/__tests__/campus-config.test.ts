import { CAMPUS_BBOX } from '@/config/campus';
import { isUuid } from '@/points/validate';

describe('CAMPUS_BBOX', () => {
  // Poligon sınır kutusu (supabase/seed.sql, routing geojson): boylam 39.7640-39.7779,
  // enlem 40.9912-40.9997. Kutu bunu her yönde küçük bir payla kapsamalı, ama şişmemeli.
  const POLYGON = { minLng: 39.764, maxLng: 39.7779, minLat: 40.9912, maxLat: 40.9997 };

  it('poligonun sınır kutusunu kapsar, payı 0.005° içinde kalır', () => {
    expect(CAMPUS_BBOX.minLng).toBeLessThan(POLYGON.minLng);
    expect(CAMPUS_BBOX.minLat).toBeLessThan(POLYGON.minLat);
    expect(CAMPUS_BBOX.maxLng).toBeGreaterThan(POLYGON.maxLng);
    expect(CAMPUS_BBOX.maxLat).toBeGreaterThan(POLYGON.maxLat);
    expect(POLYGON.minLng - CAMPUS_BBOX.minLng).toBeLessThan(0.005);
    expect(POLYGON.minLat - CAMPUS_BBOX.minLat).toBeLessThan(0.005);
    expect(CAMPUS_BBOX.maxLng - POLYGON.maxLng).toBeLessThan(0.005);
    expect(CAMPUS_BBOX.maxLat - POLYGON.maxLat).toBeLessThan(0.005);
  });
});

describe('isUuid', () => {
  it('geçerli UUID kabul edilir', () => {
    expect(isUuid('3f2b8c1e-5a4d-4e7b-9c10-2d6f8a9b0c11')).toBe(true);
    expect(isUuid('3F2B8C1E-5A4D-4E7B-9C10-2D6F8A9B0C11')).toBe(true);
  });

  it.each(['p1', '', '../x', '3f2b8c1e-5a4d-4e7b-9c10-2d6f8a9b0c1', undefined, null, 5, ['x']])(
    'geçersiz değer reddedilir: %p',
    (v) => {
      expect(isUuid(v)).toBe(false);
    },
  );
});
