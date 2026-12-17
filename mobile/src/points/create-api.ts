import { CAMPUS_SLUG, isWithinCampusBbox } from '@/config/campus';
import { isFixtureSource } from '@/config/data-source';
import { getSupabase } from '@/lib/supabase';

import { haversineMeters } from './distance';
import {
  ERROR_KEY_DESCRIPTION_REQUIRED,
  ERROR_KEY_DESCRIPTION_TOO_LONG,
  ERROR_KEY_INVALID_PHOTO,
  ERROR_KEY_MAX_PHOTOS,
  ERROR_KEY_NEARBY_DUPLICATE,
  ERROR_KEY_NOT_CONFIGURED,
  ERROR_KEY_OUTSIDE_CAMPUS,
  PointsApiError,
  toPointsApiError,
} from './errors';
import type {
  AccessibilityPointType,
  AttachedPhotoRow,
  BboxPointRow,
  CreatedPointRow,
  CreatePointInput,
  DraftPhoto,
  DraftPhotoStatus,
  NearbyPointRow,
  PointDetailRow,
} from './types';

export const DEFAULT_DUPLICATE_RADIUS_M = 15;
export const MAX_POINT_PHOTOS = 5;
export const MAX_DESCRIPTION_LENGTH = 500;
const PHOTO_BUCKET = 'point-photos';

const ALLOWED_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// Fixture modunda (EXPO_PUBLIC_DATA_SOURCE != live) yeni eklenen noktalar bellekte tutulur
// ki kullanıcı haritaya döndüğünde eklediği "pending" noktayı anında görebilsin.
const localCreatedPoints: PointDetailRow[] = [];
let localCounter = 0;

export function getLocalCreatedPoints(): readonly PointDetailRow[] {
  return localCreatedPoints;
}

export function clearLocalCreatedPoints(): void {
  localCreatedPoints.length = 0;
  localCounter = 0;
}

export function toBboxRow(p: PointDetailRow): BboxPointRow {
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

export function resolvePhotoExtension(mimeType: string, uri?: string): string | null {
  const normalized = mimeType.trim().toLowerCase();
  if (ALLOWED_MIME_EXTENSIONS[normalized]) return ALLOWED_MIME_EXTENSIONS[normalized];
  if (uri) {
    const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
    if (ext === 'jpeg' || ext === 'jpg') return 'jpg';
    if (ext === 'png' || ext === 'webp') return ext;
  }
  return null;
}

export function buildPhotoStoragePath(
  userId: string,
  pointId: string,
  index: number,
  ext: string,
  timestamp = Date.now(),
): string {
  return `${userId}/${pointId}/${timestamp}-${index}.${ext}`;
}

function client() {
  const c = getSupabase();
  if (!c) throw new PointsApiError(ERROR_KEY_NOT_CONFIGURED);
  return c;
}

// api_contract.md §3.1 — check_nearby_points (RPC)
export async function checkNearbyPoints(params: {
  type: AccessibilityPointType;
  lat: number;
  lng: number;
  radiusM?: number;
}): Promise<NearbyPointRow[]> {
  const radiusM = params.radiusM ?? DEFAULT_DUPLICATE_RADIUS_M;
  if (isFixtureSource()) {
    return localCreatedPoints
      .filter((p) => p.type === params.type && p.status !== 'rejected')
      .map((p) => ({
        id: p.id,
        type: p.type,
        lat: p.lat,
        lng: p.lng,
        description: p.description,
        status: p.status as 'pending' | 'approved',
        distance_m: Math.round(
          haversineMeters(
            { latitude: params.lat, longitude: params.lng },
            { latitude: p.lat, longitude: p.lng },
          ),
        ),
      }))
      .filter((p) => p.distance_m <= radiusM)
      .sort((a, b) => a.distance_m - b.distance_m)
      .slice(0, 5);
  }

  const supabase = client();
  try {
    const { data, error } = await supabase.rpc('check_nearby_points', {
      p_type: params.type,
      p_lat: params.lat,
      p_lng: params.lng,
      p_radius_m: radiusM,
    });
    if (error) throw error;
    return (data ?? []) as NearbyPointRow[];
  } catch (e) {
    throw toPointsApiError(e);
  }
}

// api_contract.md §3.2 — create_accessibility_point (RPC)
export async function createAccessibilityPoint(
  input: CreatePointInput,
  userId?: string,
): Promise<CreatedPointRow> {
  const description = input.description.trim();
  if (!description) throw new PointsApiError(ERROR_KEY_DESCRIPTION_REQUIRED);
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new PointsApiError(ERROR_KEY_DESCRIPTION_TOO_LONG);
  }

  const radiusM = input.duplicateRadiusM ?? DEFAULT_DUPLICATE_RADIUS_M;
  const confirmDuplicate = input.confirmDuplicate ?? false;

  if (isFixtureSource()) {
    if (!isWithinCampusBbox(input.lat, input.lng)) {
      throw new PointsApiError(ERROR_KEY_OUTSIDE_CAMPUS);
    }
    if (!confirmDuplicate) {
      const nearby = await checkNearbyPoints({
        type: input.type,
        lat: input.lat,
        lng: input.lng,
        radiusM,
      });
      if (nearby.length > 0) throw new PointsApiError(ERROR_KEY_NEARBY_DUPLICATE);
    }
    localCounter += 1;
    const now = new Date().toISOString();
    const id = `00000000-0000-4000-8000-${String(localCounter).padStart(12, '0')}`;
    const detail: PointDetailRow = {
      id,
      campus_id: '00000000-0000-4000-8000-000000000000',
      type: input.type,
      lat: input.lat,
      lng: input.lng,
      description,
      status: 'pending',
      slope_pct: input.slopePct ?? null,
      width_cm: input.widthCm ?? null,
      created_by: userId ?? null,
      created_at: now,
      updated_at: now,
      photos: [],
      approve_count: 0,
      reject_count: 0,
    };
    localCreatedPoints.unshift(detail);
    return {
      id: detail.id,
      campus_id: detail.campus_id,
      type: detail.type,
      lat: detail.lat,
      lng: detail.lng,
      description: detail.description,
      status: detail.status,
      slope_pct: detail.slope_pct,
      width_cm: detail.width_cm,
      created_at: detail.created_at,
      updated_at: detail.updated_at,
    };
  }

  const supabase = client();
  try {
    const { data, error } = await supabase
      .rpc('create_accessibility_point', {
        p_type: input.type,
        p_lat: input.lat,
        p_lng: input.lng,
        p_description: description,
        p_slope_pct: input.slopePct ?? null,
        p_width_cm: input.widthCm ?? null,
        p_campus_slug: CAMPUS_SLUG,
        p_confirm_duplicate: confirmDuplicate,
        p_duplicate_radius_m: radiusM,
      })
      .single();
    if (error) throw error;
    return data as CreatedPointRow;
  } catch (e) {
    throw toPointsApiError(e);
  }
}

// api_contract.md §3 + §3.3 — Storage yükleme (`point-photos`) + `attach_point_photo` (RPC)
export async function uploadAndAttachPointPhoto(params: {
  userId: string;
  pointId: string;
  photo: DraftPhoto;
  index: number;
}): Promise<AttachedPhotoRow> {
  const ext = resolvePhotoExtension(params.photo.mimeType, params.photo.uri);
  if (!ext) throw new PointsApiError(ERROR_KEY_INVALID_PHOTO);

  const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  const storagePath = buildPhotoStoragePath(params.userId, params.pointId, params.index, ext);

  if (isFixtureSource()) {
    const now = new Date().toISOString();
    const row: AttachedPhotoRow = {
      id: `photo-${params.pointId}-${params.index}`,
      point_id: params.pointId,
      storage_path: storagePath,
      created_at: now,
    };
    const existing = localCreatedPoints.find((p) => p.id === params.pointId);
    if (existing) {
      if (existing.photos.length >= MAX_POINT_PHOTOS) {
        throw new PointsApiError(ERROR_KEY_MAX_PHOTOS);
      }
      existing.photos.push({ id: row.id, storage_path: storagePath, created_at: now });
    }
    return row;
  }

  const supabase = client();
  try {
    const response = await fetch(params.photo.uri);
    const buffer = await response.arrayBuffer();
    const { error: uploadError } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(storagePath, buffer, { contentType, upsert: false });
    if (uploadError) throw uploadError;

    const { data, error: attachError } = await supabase
      .rpc('attach_point_photo', {
        p_point_id: params.pointId,
        p_storage_path: storagePath,
      })
      .single();
    if (attachError) throw attachError;
    return data as AttachedPhotoRow;
  } catch (e) {
    throw toPointsApiError(e);
  }
}

export async function submitPointWithPhotos(params: {
  userId: string;
  input: CreatePointInput;
  photos: readonly DraftPhoto[];
  onPhotoStatus?: (photoId: string, status: DraftPhotoStatus) => void;
}): Promise<{ point: CreatedPointRow; attachedPhotos: AttachedPhotoRow[] }> {
  if (params.photos.length > MAX_POINT_PHOTOS) {
    throw new PointsApiError(ERROR_KEY_MAX_PHOTOS);
  }
  const point = await createAccessibilityPoint(params.input, params.userId);
  const attachedPhotos: AttachedPhotoRow[] = [];

  for (let i = 0; i < params.photos.length; i += 1) {
    const photo = params.photos[i];
    params.onPhotoStatus?.(photo.id, 'uploading');
    try {
      const attached = await uploadAndAttachPointPhoto({
        userId: params.userId,
        pointId: point.id,
        photo,
        index: i,
      });
      attachedPhotos.push(attached);
      params.onPhotoStatus?.(photo.id, 'uploaded');
    } catch (e) {
      params.onPhotoStatus?.(photo.id, 'error');
      throw toPointsApiError(e);
    }
  }

  return { point, attachedPhotos };
}
