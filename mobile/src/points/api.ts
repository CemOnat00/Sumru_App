import { isFixtureSource } from '@/config/data-source';
import { getSupabase } from '@/lib/supabase';

import type { Bbox } from './bbox';
import { ERROR_KEY_NOT_CONFIGURED, PointsApiError, toPointsApiError } from './errors';
import { fixturePointDetail, fixturePointsInBbox } from './fixtures';
import type { AccessibilityPointType, BboxPointRow, PointDetailRow } from './types';

// Yalnızca api_contract.md'deki RPC'ler (§1 points_in_bbox, §2 get_point_detail); girişsiz okuma.
// Fixture modunda (EXPO_PUBLIC_DATA_SOURCE != live) yerel örnek veri döner, ağ isteği atılmaz.

function client() {
  const c = getSupabase();
  if (!c) throw new PointsApiError(ERROR_KEY_NOT_CONFIGURED);
  return c;
}

export async function fetchPointsInBbox(
  bbox: Bbox,
  types?: readonly AccessibilityPointType[],
): Promise<BboxPointRow[]> {
  if (isFixtureSource()) return fixturePointsInBbox(bbox, types);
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
  if (isFixtureSource()) return fixturePointDetail(id);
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
