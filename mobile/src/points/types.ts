// Tipler supabase/docs/api_contract.md (points_in_bbox) ile birebir.

export type AccessibilityPointType = 'ramp' | 'elevator' | 'accessible_wc' | 'accessible_parking';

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
