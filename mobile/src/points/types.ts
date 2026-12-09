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
