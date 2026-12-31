// Tipler supabase/docs/api_contract.md (§1, §2, §3.1, §3.2, §3.3) ile birebir.

// Kullanıcının ekleyebildiği türler (create_accessibility_point).
export type UserPointType = 'ramp' | 'elevator' | 'accessible_wc' | 'accessible_parking';

// 'entrance' (bina girişi) yalnızca ekip verisidir.
export type AccessibilityPointType = UserPointType | 'entrance';

export type AccessibilityPointStatus = 'pending' | 'approved' | 'rejected';

export interface BboxPointRow {
  id: string; // UUID
  campus_id: string; // UUID
  type: AccessibilityPointType;
  lat: number;
  lng: number;
  description: string;
  status: AccessibilityPointStatus;
  slope_pct: number | null;
  width_cm: number | null;
  photo_count: number;
  created_at: string; // ISO 8601 TIMESTAMPTZ
  updated_at: string; // ISO 8601 TIMESTAMPTZ
}

// get_point_detail (api_contract.md §2) ile birebir.
export interface PointPhotoItem {
  id: string; // UUID
  storage_path: string; // örn: "{user_id}/{point_id}/1701800000.jpg"
  created_at: string; // ISO 8601 TIMESTAMPTZ
}

export interface PointDetailRow {
  id: string; // UUID
  campus_id: string; // UUID
  type: AccessibilityPointType;
  lat: number;
  lng: number;
  description: string;
  status: AccessibilityPointStatus;
  slope_pct: number | null;
  width_cm: number | null;
  created_by: string | null; // Seed verilerinde null olabilir
  created_at: string;
  updated_at: string;
  photos: PointPhotoItem[];
  approve_count: number;
  reject_count: number;
}

// check_nearby_points (api_contract.md §3.1) ile birebir.
export interface NearbyPointRow {
  id: string;
  type: AccessibilityPointType;
  lat: number;
  lng: number;
  description: string;
  status: 'pending' | 'approved';
  distance_m: number;
}

// create_accessibility_point (api_contract.md §3.2) girdi ve dönüşü.
export interface CreatePointInput {
  type: UserPointType;
  lat: number;
  lng: number;
  description: string;
  slopePct?: number | null;
  widthCm?: number | null;
  confirmDuplicate?: boolean;
  duplicateRadiusM?: number;
}

export interface CreatedPointRow {
  id: string;
  campus_id: string;
  type: AccessibilityPointType;
  lat: number;
  lng: number;
  description: string;
  status: AccessibilityPointStatus;
  slope_pct: number | null;
  width_cm: number | null;
  created_at: string;
  updated_at: string;
}

// attach_point_photo (api_contract.md §3.3) dönüşü.
export interface AttachedPhotoRow {
  id: string;
  point_id: string;
  storage_path: string;
  created_at: string;
}

export type DraftPhotoStatus = 'ready' | 'uploading' | 'uploaded' | 'error';

export interface DraftPhoto {
  id: string;
  uri: string;
  mimeType: string;
  status: DraftPhotoStatus;
}
