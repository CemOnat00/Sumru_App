import { isFixtureSource } from '@/config/data-source';
import { getSupabase } from '@/lib/supabase';

import type { Bbox } from './bbox';
import { getLocalCreatedPoints, toBboxRow } from './create-api';
import { ERROR_KEY_NOT_CONFIGURED, PointsApiError, toPointsApiError } from './errors';
import { fixturePointDetail, fixturePointsInBbox } from './fixtures';
import type { AccessibilityPointType, BboxPointRow, PointDetailRow } from './types';

// Yalnızca api_contract.md'deki RPC'ler (§1 points_in_bbox, §2 get_point_detail); girişsiz okuma.
// Fixture modunda (EXPO_PUBLIC_DATA_SOURCE != live) yerel örnek veri ve yeni eklenen noktalar döner,
// ağ isteği atılmaz.

function client() {
  const c = getSupabase();
  if (!c) throw new PointsApiError(ERROR_KEY_NOT_CONFIGURED);
  return c;
}

export async function fetchPointsInBbox(
  bbox: Bbox,
  types?: readonly AccessibilityPointType[],
): Promise<BboxPointRow[]> {
  if (isFixtureSource()) {
    const local = getLocalCreatedPoints()
      .map(toBboxRow)
      .filter(
        (p) =>
          p.lng >= bbox.minLng &&
          p.lng <= bbox.maxLng &&
          p.lat >= bbox.minLat &&
          p.lat <= bbox.maxLat &&
          (!types?.length || types.includes(p.type)),
      );
    return [...local, ...fixturePointsInBbox(bbox, types)];
  }
  const supabase = client();
  try {
    const { data, error } = await supabase.rpc('points_in_bbox', {
      min_lng: bbox.minLng,
      min_lat: bbox.minLat,
      max_lng: bbox.maxLng,
      max_lat: bbox.maxLat,
      point_types: types && types.length > 0 ? [...types] : null,
    });
    if (error) throw error;
    return (data ?? []) as BboxPointRow[];
  } catch (e) {
    throw toPointsApiError(e);
  }
}

// Kayıt yok ya da erişim izni yok (ör. anon için rejected) ise null.
export async function fetchPointDetail(id: string): Promise<PointDetailRow | null> {
  if (isFixtureSource()) {
    const local = getLocalCreatedPoints().find((p) => p.id === id);
    return local ?? fixturePointDetail(id);
  }
  const supabase = client();
  try {
    const { data, error } = await supabase
      .rpc('get_point_detail', { p_point_id: id })
      .maybeSingle();
    if (error) throw error;
    return (data ?? null) as PointDetailRow | null;
  } catch (e) {
    throw toPointsApiError(e);
  }
}
