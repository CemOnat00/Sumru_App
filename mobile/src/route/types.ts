// Tipler supabase/migrations/20261207135144_routing_rpc_calculate_route.sql (Burak) çıktısıyla
// birebir. `instruction` Türkçe yedek metindir ve ekranda KULLANILMAZ (9 Aralık kararı):
// cümle instruction_key + instruction_params'tan i18n ile kurulur.
import type { MapCoordinate } from '@/components/map/types';

export type RouteProfile = 'hareket_kisitli' | 'standart';

export const ROUTE_PROFILES: readonly RouteProfile[] = ['hareket_kisitli', 'standart'];

export type RouteTurn =
  | 'start'
  | 'straight'
  | 'slight_right'
  | 'right'
  | 'sharp_right'
  | 'slight_left'
  | 'left'
  | 'sharp_left'
  | 'arrive';

export type RouteInstructionKey =
  | 'route.step.start'
  | 'route.step.straight'
  | 'route.step.turn'
  | 'route.step.arrive'
  | 'route.step.already_at_destination';

export interface RouteStepParams {
  start_label?: string | null; // yalnızca start adımı
  turn?: RouteTurn;
  highway_key?: string | null;
  road_name?: string | null;
  distance_m?: number;
  is_steps?: boolean;
  destination?: string | null; // arrive ve already_at_destination
}

export interface RouteStep {
  step_no: number;
  turn: RouteTurn;
  instruction_key: RouteInstructionKey;
  instruction_params: RouteStepParams;
  instruction: string; // ekranda kullanılmaz
  distance_m: number;
  highway: string | null;
  highway_key: string | null;
  road_name: string | null;
  is_steps: boolean;
  location: MapCoordinate;
}

// start/end: koordinat RPC'sinde ad YOK; bina RPC'sinde building_id, code, name var.
export interface RouteEndpoint {
  latitude: number;
  longitude: number;
  edge_id?: number;
  edge_fraction?: number;
  snap_distance_m?: number;
  snapped_point?: MapCoordinate;
  building_id?: string;
  code?: string;
  name?: string | null;
}

export interface RouteSummary {
  total_distance_m: number;
  estimated_duration_min: number;
  segment_count: number;
  written_step_count: number;
  steps_segments_count: number;
  polyline_points_count: number;
}

export interface RouteResponse {
  campus_slug: string;
  profile: RouteProfile;
  voice_guidance: boolean;
  already_at_destination: boolean;
  start: RouteEndpoint;
  end: RouteEndpoint;
  summary: RouteSummary;
  written_steps: RouteStep[];
  polyline: MapCoordinate[]; // { latitude, longitude } (MapCoordinate ile aynı)
  geojson: { type: 'FeatureCollection'; features: unknown[] };
}

// İstemci girdisi. name yalnızca koordinat RPC'sinde istemcide taşınır (RPC ad almaz).
export interface RoutePoint {
  lat: number;
  lng: number;
  name?: string | null;
}

export interface RouteRequest {
  start: RoutePoint;
  end: RoutePoint;
  profile: RouteProfile;
}

export interface BuildingRouteRequest {
  startCode: string;
  endCode: string;
  profile: RouteProfile;
}

// RPC hata anahtarları (DETAIL = 'route.error.<x>').
export const ROUTE_ERROR_KEYS = [
  'route.error.invalid_profile',
  'route.error.invalid_coordinates',
  'route.error.campus_not_found',
  'route.error.out_of_campus',
  'route.error.too_far_from_path',
  'route.error.no_route',
  'route.error.building_not_found',
] as const;

export type RouteErrorKey = (typeof ROUTE_ERROR_KEYS)[number];
