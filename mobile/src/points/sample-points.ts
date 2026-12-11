// Yalnızca test fixture'ı (T-57'den beri uygulama ekranlarında kullanılmaz). Gerçek nokta değildir.
// Konumlar varsayılan bölge merkezinden ofsetle üretilir (koordinat burada sabit tutulmaz).
import { DEFAULT_REGION } from '@/config/default-region';

import type { AccessibilityPointStatus, AccessibilityPointType, BboxPointRow } from './types';

const SAMPLE_CAMPUS_ID = '00000000-0000-4000-8000-000000000000';
const SAMPLE_TIME = '2026-12-01T00:00:00Z';

type Sample = readonly [
  type: AccessibilityPointType,
  status: AccessibilityPointStatus,
  dLat: number,
  dLng: number,
  description: string,
];

const SAMPLES: readonly Sample[] = [
  ['ramp', 'approved', 0.003, -0.004, 'Örnek rampa A'],
  ['ramp', 'pending', -0.002, 0.003, 'Örnek rampa B'],
  ['elevator', 'approved', -0.0005, -0.0015, 'Örnek asansör A'],
  ['elevator', 'pending', 0.0025, 0.004, 'Örnek asansör B'],
  ['accessible_wc', 'approved', 0.0015, 0.0005, 'Örnek engelli WC A'],
  ['accessible_wc', 'pending', -0.003, -0.003, 'Örnek engelli WC B'],
  ['accessible_parking', 'approved', -0.001, 0.0015, 'Örnek engelli otopark A'],
  ['accessible_parking', 'pending', 0.004, 0.001, 'Örnek engelli otopark B'],
];

export const SAMPLE_POINT_ROWS: readonly BboxPointRow[] = SAMPLES.map(
  ([type, status, dLat, dLng, description], i) => ({
    id: `sample-point-${i + 1}`,
    campus_id: SAMPLE_CAMPUS_ID,
    type,
    lat: DEFAULT_REGION.latitude + dLat,
    lng: DEFAULT_REGION.longitude + dLng,
    description,
    status,
    slope_pct: null,
    width_cm: null,
    photo_count: 0,
    created_at: SAMPLE_TIME,
    updated_at: SAMPLE_TIME,
  }),
);
