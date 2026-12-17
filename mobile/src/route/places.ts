import { CAMPUS_SLUG } from '@/config/campus';
import { isFixtureSource } from '@/config/data-source';
import { getSupabase } from '@/lib/supabase';

import { fixtureDelay } from './delay';
import { notConfiguredRouteError, toRouteApiError } from './errors';
import placesFixture from './fixtures/places.json';

// Doğrudan okunabilir referans tabloları (supabase/docs/api_contract.md §4): lat/lng sütunları
// hazır, WKB çözümü gerekmez. Kampüs süzgeci campuses.slug üzerinden gömülü (embedded) filtredir.

export interface BuildingRow {
  id: string;
  code: string | null;
  name: string;
  lat: number;
  lng: number;
}

export interface EntranceRow {
  id: string;
  building_id: string;
  label: string;
  is_main: boolean;
  is_accessible: boolean;
  description: string | null;
  lat: number;
  lng: number;
}

export interface PoiRow {
  id: string;
  building_id: string | null;
  default_entrance_id: string | null;
  name: string;
  category: string;
  lat: number;
  lng: number;
}

export interface PlacesData {
  buildings: BuildingRow[];
  entrances: EntranceRow[];
  pois: PoiRow[];
  // Yalnızca fixture: hedef olabilecek bina kimlikleri (diğer binalar yalnızca başlangıç adayı).
  // Canlıda yoktur; tüm binalar hedef sayılır.
  destinationBuildingIds?: string[];
}

export type PlaceKind = 'building' | 'entrance' | 'poi';

// Ekranda seçilebilir yer. Bilgi yalnızca renkle verilmesin diye isAccessible ayrı alan.
export interface Place {
  id: string;
  kind: PlaceKind;
  name: string;
  lat: number;
  lng: number;
  buildingCode: string | null;
  isAccessible?: boolean;
  category?: string;
}

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name, 'tr');

const buildingPlace = (b: BuildingRow): Place => ({
  id: b.id,
  kind: 'building',
  name: b.name,
  lat: b.lat,
  lng: b.lng,
  buildingCode: b.code,
});

const poiPlace = (p: PoiRow, codeOf: Map<string, string | null>): Place => ({
  id: p.id,
  kind: 'poi',
  name: p.name,
  lat: p.lat,
  lng: p.lng,
  buildingCode: p.building_id ? (codeOf.get(p.building_id) ?? null) : null,
  category: p.category,
});

const codeMap = (data: PlacesData) => new Map(data.buildings.map((b) => [b.id, b.code]));

// Hedef listesi: binalar + POI'ler.
export function toDestinations(data: PlacesData): Place[] {
  const codeOf = codeMap(data);
  const allowed = data.destinationBuildingIds ? new Set(data.destinationBuildingIds) : null;
  const buildings = data.buildings.filter((b) => !allowed || allowed.has(b.id));
  const pois = data.pois.filter((p) => !allowed || (p.building_id && allowed.has(p.building_id)));
  return [...buildings.map(buildingPlace), ...pois.map((p) => poiPlace(p, codeOf))].sort(byName);
}

// Başlangıç listesi: bina girişleri + binalar. Giriş adı etikettir; erişilebilir giriş işaretlidir.
export function toStartPlaces(data: PlacesData): Place[] {
  const codeOf = codeMap(data);
  const entrances: Place[] = data.entrances.map((e) => ({
    id: e.id,
    kind: 'entrance',
    name: e.label,
    lat: e.lat,
    lng: e.lng,
    buildingCode: codeOf.get(e.building_id) ?? null,
    isAccessible: e.is_accessible,
  }));
  return [...data.buildings.map(buildingPlace), ...entrances].sort(byName);
}

function client() {
  const c = getSupabase();
  if (!c) throw notConfiguredRouteError();
  return c;
}

export async function fetchPlaces(): Promise<PlacesData> {
  try {
    if (isFixtureSource()) {
      await fixtureDelay();
      return JSON.parse(JSON.stringify(placesFixture)) as PlacesData;
    }
    const supabase = client();
    const [buildings, entrances, pois] = await Promise.all([
      supabase
        .from('buildings')
        .select('id,code,name,lat,lng,campuses!inner(slug)')
        .eq('campuses.slug', CAMPUS_SLUG),
      supabase
        .from('building_entrances')
        .select(
          'id,building_id,label,is_main,is_accessible,description,lat,lng,buildings!inner(campuses!inner(slug))',
        )
        .eq('buildings.campuses.slug', CAMPUS_SLUG),
      supabase
        .from('pois')
        .select('id,building_id,default_entrance_id,name,category,lat,lng,campuses!inner(slug)')
        .eq('campuses.slug', CAMPUS_SLUG),
    ]);
    for (const r of [buildings, entrances, pois]) if (r.error) throw r.error;
    // Gömülü süzgeç alanlarını (campuses, buildings) atar.
    const strip = <T extends object>(rows: unknown, drop: string[]): T[] =>
      ((rows ?? []) as Record<string, unknown>[]).map((row) => {
        const copy = { ...row };
        for (const k of drop) delete copy[k];
        return copy as T;
      });
    return {
      buildings: strip<BuildingRow>(buildings.data, ['campuses']),
      entrances: strip<EntranceRow>(entrances.data, ['buildings']),
      pois: strip<PoiRow>(pois.data, ['campuses']),
    };
  } catch (e) {
    // Ağ hatası errors.network olarak kalır (yeniden deneme kuralı); diğerleri route.error.generic.
    throw toRouteApiError(e);
  }
}
