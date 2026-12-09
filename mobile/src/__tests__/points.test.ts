import { DEFAULT_REGION } from '@/config/default-region';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { toMapMarkers } from '@/points/to-map-markers';
import type { AccessibilityPointType, BboxPointRow } from '@/points/types';

const row = (over: Partial<BboxPointRow> = {}): BboxPointRow => ({
  id: 'p1',
  campus_id: 'c1',
  type: 'ramp',
  lat: 12.5,
  lng: 34.5,
  description: 'Açıklama',
  status: 'approved',
  slope_pct: 5,
  width_cm: 120,
  photo_count: 2,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-02T00:00:00Z',
  ...over,
});

describe('toMapMarkers', () => {
  it('alanları eşler: lat/lng -> coordinate, description -> title, type -> kind, status', () => {
    expect(toMapMarkers([row(), row({ id: 'p2', type: 'elevator', status: 'pending' })])).toEqual([
      {
        id: 'p1',
        coordinate: { latitude: 12.5, longitude: 34.5 },
        title: 'Açıklama',
        kind: 'ramp',
        status: 'approved',
      },
      {
        id: 'p2',
        coordinate: { latitude: 12.5, longitude: 34.5 },
        title: 'Açıklama',
        kind: 'elevator',
        status: 'pending',
      },
    ]);
  });

  it('rejected noktaları haritaya vermez', () => {
    const markers = toMapMarkers([
      row({ id: 'a' }),
      row({ id: 'b', status: 'rejected' }),
      row({ id: 'c', status: 'pending' }),
    ]);

    expect(markers.map((m) => m.id)).toEqual(['a', 'c']);
  });
});

describe('örnek veri', () => {
  it('4 türün hepsini ve en az 2 pending noktayı içerir; reddedilen yoktur', () => {
    const types = new Set<AccessibilityPointType>(SAMPLE_POINT_ROWS.map((r) => r.type));
    expect(types).toEqual(new Set(['ramp', 'elevator', 'accessible_wc', 'accessible_parking']));
    expect(SAMPLE_POINT_ROWS.filter((r) => r.status === 'pending').length).toBeGreaterThanOrEqual(
      2,
    );
    expect(SAMPLE_POINT_ROWS.some((r) => r.status === 'rejected')).toBe(false);
  });

  it('konumları varsayılan bölge merkezinin yakınındadır (ofsetle üretilmiş)', () => {
    for (const r of SAMPLE_POINT_ROWS) {
      expect(Math.abs(r.lat - DEFAULT_REGION.latitude)).toBeLessThan(0.02);
      expect(Math.abs(r.lng - DEFAULT_REGION.longitude)).toBeLessThan(0.02);
    }
  });
});
