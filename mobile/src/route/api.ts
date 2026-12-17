import { CAMPUS_SLUG } from '@/config/campus';
import { isFixtureSource } from '@/config/data-source';
import { getSupabase } from '@/lib/supabase';

import { fixtureDelay } from './delay';
import { notConfiguredRouteError, RouteApiError, toRouteApiError } from './errors';
import { pickFixtureRoute } from './fixture-routes';
import placesFixture from './fixtures/places.json';
import { withClientNames } from './names';
import type { BuildingRouteRequest, RouteRequest, RouteResponse } from './types';

// Yalnızca Burak'ın RPC'leri: calculate_route ve calculate_route_between_buildings
// (supabase/migrations/20261207135144_routing_rpc_calculate_route.sql). Girişsiz çağrılır.

function client() {
  const c = getSupabase();
  if (!c) throw notConfiguredRouteError();
  return c;
}

function assertRoute(data: unknown): RouteResponse {
  const r = data as Partial<RouteResponse> | null;
  if (!r || !Array.isArray(r.written_steps) || !Array.isArray(r.polyline) || !r.summary) {
    throw new RouteApiError('route.error.generic');
  }
  return r as RouteResponse;
}

export async function calculateRoute({
  start,
  end,
  profile,
}: RouteRequest): Promise<RouteResponse> {
  try {
    if (isFixtureSource()) {
      await fixtureDelay();
      return withClientNames(pickFixtureRoute(profile, start, end), start.name, end.name);
    }
    const { data, error } = await client().rpc('calculate_route', {
      p_campus_slug: CAMPUS_SLUG,
      p_start_lat: start.lat,
      p_start_lng: start.lng,
      p_end_lat: end.lat,
      p_end_lng: end.lng,
      p_profile: profile,
    });
    if (error) throw error;
    return withClientNames(assertRoute(data), start.name, end.name);
  } catch (e) {
    throw toRouteApiError(e);
  }
}

export async function calculateRouteBetweenBuildings({
  startCode,
  endCode,
  profile,
}: BuildingRouteRequest): Promise<RouteResponse> {
  try {
    if (isFixtureSource()) {
      await fixtureDelay();
      const start = placesFixture.buildings.find((b) => b.code === startCode);
      const end = placesFixture.buildings.find((b) => b.code === endCode);
      if (!start || !end) throw new RouteApiError('route.error.building_not_found');
      // Gerçek RPC bina adlarını kendisi döner; fixture'da adlar bina listesinden işlenir.
      return withClientNames(pickFixtureRoute(profile, start, end), start.name, end.name);
    }
    const { data, error } = await client().rpc('calculate_route_between_buildings', {
      p_campus_slug: CAMPUS_SLUG,
      p_start_building_code: startCode,
      p_end_building_code: endCode,
      p_profile: profile,
    });
    if (error) throw error;
    return assertRoute(data);
  } catch (e) {
    throw toRouteApiError(e);
  }
}
