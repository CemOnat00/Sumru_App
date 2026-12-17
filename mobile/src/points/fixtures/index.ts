import type { Bbox } from '@/points/bbox';
import type { AccessibilityPointType, BboxPointRow, PointDetailRow } from '@/points/types';

import data from './points.json';

// Örnek veri (T-58, fixture modu): gerçek nokta değildir; açıklamalar "(örnek veri)" ile biter.
const POINTS = data as PointDetailRow[];

function toBboxRow(p: PointDetailRow): BboxPointRow {
  return {
    id: p.id,
    campus_id: p.campus_id,
    type: p.type,
    lat: p.lat,
    lng: p.lng,
    description: p.description,
    status: p.status,
    slope_pct: p.slope_pct,
    width_cm: p.width_cm,
    photo_count: p.photos.length,
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

// rejected anon için görünmez (sözleşme davranışı).
const VISIBLE = POINTS.filter((p) => p.status !== 'rejected');

export function fixturePointsInBbox(
  bbox: Bbox,
  types?: readonly AccessibilityPointType[],
): BboxPointRow[] {
  return VISIBLE.filter(
    (p) =>
      p.lng >= bbox.minLng &&
      p.lng <= bbox.maxLng &&
      p.lat >= bbox.minLat &&
      p.lat <= bbox.maxLat &&
      (!types?.length || types.includes(p.type)),
  ).map(toBboxRow);
}

export function fixturePointDetail(id: string): PointDetailRow | null {
  return VISIBLE.find((p) => p.id === id) ?? null;
}
