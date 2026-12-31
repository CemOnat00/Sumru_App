import { BUILDING_INFO_CODES } from '@/config/building-info';
import { CAMPUS_SLUG } from '@/config/campus';
import { isFixtureSource } from '@/config/data-source';
import { INDOOR_POI_CATEGORIES } from '@/config/route-targets';
import { getSupabase } from '@/lib/supabase';
import { haversineMeters } from '@/points/distance';

import { fixtureDelay } from './delay';
import type { RouteProfile } from './types';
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

// 'point': erişilebilirlik noktası (nokta detayından "Buraya rota"); 'location': kullanıcının
// konumu. İkisi de koordinat rotasıyla gider.
export type PlaceKind = 'building' | 'entrance' | 'poi' | 'point' | 'location';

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
  // Kampüs kapısı: binaya bağlı olmayan `other` POI (saha formu kuralı).
  isGate?: boolean;
}

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name, 'tr');

// Bina için rota noktası: profile uygun giriş (hareket_kisitli: erişilebilir, standart: ana giriş;
// RPC'nin bina rotasındaki seçimiyle aynı), yoksa bina konumu. Koordinat rotasında hedef bina
// merkezi değil giriş olmalı.
function entranceFor(data: PlacesData, building: BuildingRow, profile: RouteProfile) {
  const own = data.entrances.filter((e) => e.building_id === building.id);
  return (
    own.find((e) => (profile === 'hareket_kisitli' ? e.is_accessible : e.is_main)) ??
    own.find((e) => e.is_main) ??
    own[0]
  );
}

const buildingPlace = (data: PlacesData, b: BuildingRow, profile: RouteProfile): Place => {
  const e = entranceFor(data, b, profile);
  return {
    id: b.id,
    kind: 'building',
    name: b.name,
    lat: e?.lat ?? b.lat,
    lng: e?.lng ?? b.lng,
    buildingCode: b.code,
  };
};

const poiPlace = (p: PoiRow, codeOf: Map<string, string | null>): Place => ({
  id: p.id,
  kind: 'poi',
  name: p.name,
  lat: p.lat,
  lng: p.lng,
  buildingCode: p.building_id ? (codeOf.get(p.building_id) ?? null) : null,
  category: p.category,
  ...(isGatePoi(p) ? { isGate: true } : {}),
});

const isGatePoi = (p: PoiRow) => p.category === 'other' && !p.building_id;

const codeMap = (data: PlacesData) => new Map(data.buildings.map((b) => [b.id, b.code]));

// Ad karşılaştırma: boşluk ve büyük-küçük harf farkı önemsiz (Türkçe İ/I).
const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');

// Hedef listesi: binalar + POI'ler. Listedeki bağlı binasıyla aynı adı taşıyan POI (ör. binanın
// "academic" kaydı) aynı hedefi iki kez göstereceği için alınmaz. Bina içi kayıt (engelli WC) da
// alınmaz: rota ona değil, binaya verilir.
export function toDestinations(
  data: PlacesData,
  profile: RouteProfile = 'hareket_kisitli',
): Place[] {
  const codeOf = codeMap(data);
  const allowed = data.destinationBuildingIds ? new Set(data.destinationBuildingIds) : null;
  const buildings = data.buildings.filter((b) => !allowed || allowed.has(b.id));
  const listed = new Map(buildings.map((b) => [b.id, nameKey(b.name)]));
  const pois = data.pois.filter(
    (p) =>
      (!allowed || (p.building_id && allowed.has(p.building_id))) &&
      !(p.building_id && listed.get(p.building_id) === nameKey(p.name)) &&
      !(p.building_id && INDOOR_POI_CATEGORIES.includes(p.category)),
  );
  return [
    ...buildings.map((b) => buildingPlace(data, b, profile)),
    ...pois.map((p) => poiPlace(p, codeOf)),
  ].sort(byName);
}

// Hedef koordinatını bir bina, giriş ya da POI ile eşleştirme eşiği (metre).
const SAME_PLACE_M = 1;

// Hareket kısıtlı profilde hedef binanın (ya da binaya bağlı POI'nin) giriş kaydı var ama hiçbiri
// erişilebilir değilse true. Rota RPC'si bu durumda ana girişe düşüp başarılı döner. Giriş kaydı
// yoksa bilgi yoktur: false. Bina hem koddan hem koordinattan aranır ve biri yeterlidir; böylece
// eksik ya da yanlış URL parametresi (dKind, dCode) uyarıyı gizleyemez.
export function lacksAccessibleEntrance(
  data: PlacesData,
  destination: Place,
  profile: RouteProfile,
): boolean {
  if (profile !== 'hareket_kisitli') return false;
  return buildingIdsAt(data, destination).some((id) => {
    const own = data.entrances.filter((e) => e.building_id === id);
    return own.length > 0 && !own.some((e) => e.is_accessible === true);
  });
}

// Hedefin ait olduğu binalar: koddan ve koordinattan.
function buildingIdsAt(data: PlacesData, destination: Place): string[] {
  const here = { latitude: destination.lat, longitude: destination.lng };
  const atDestination = (p: { lat: number; lng: number }) =>
    haversineMeters(here, { latitude: p.lat, longitude: p.lng }) < SAME_PLACE_M;
  const ids = new Set<string | null>([
    ...data.buildings
      .filter(
        (b) =>
          (destination.buildingCode && b.code === destination.buildingCode) || atDestination(b),
      )
      .map((b) => b.id),
    ...data.entrances.filter(atDestination).map((e) => e.building_id),
    ...data.pois.filter(atDestination).map((p) => p.building_id),
  ]);
  return [...ids].filter((id): id is string => Boolean(id));
}

// Hedefin bilgi sayfası olan bina kodu; yoksa null. Yer verisi yoksa yalnızca hedefin kendi kodu.
export function buildingInfoCode(
  data: PlacesData | undefined,
  destination: Place | null,
): string | null {
  if (!destination) return null;
  const ids = data ? buildingIdsAt(data, destination) : [];
  const codes = [
    destination.buildingCode,
    ...(data?.buildings.filter((b) => ids.includes(b.id)).map((b) => b.code) ?? []),
  ];
  return codes.find((c): c is string => Boolean(c) && BUILDING_INFO_CODES.includes(c!)) ?? null;
}

// Başlangıç adayı olan POI kategorileri (C2 "Durak" ve "Otopark" grupları).
export const START_POI_CATEGORIES = ['transit', 'parking'] as const;

// Başlangıç listesi: bina girişleri + binalar + kapı/durak/otopark POI'leri. Giriş adı etikettir;
// erişilebilir giriş işaretlidir.
export function toStartPlaces(
  data: PlacesData,
  profile: RouteProfile = 'hareket_kisitli',
): Place[] {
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
  const pois = data.pois
    .filter((p) => isGatePoi(p) || (START_POI_CATEGORIES as readonly string[]).includes(p.category))
    .map((p) => poiPlace(p, codeOf));
  return [
    ...data.buildings.map((b) => buildingPlace(data, b, profile)),
    ...entrances,
    ...pois,
  ].sort(byName);
}

// Başlangıç ekranı grupları (her grup kendi içinde ada göre sıralı kalır): binalar ve girişler,
// kapılar, duraklar, otoparklar. Boş grup boş dizidir.
export function groupStartPlaces(places: Place[]) {
  const isPoi = (p: Place, category: string) => p.kind === 'poi' && p.category === category;
  return {
    places: places.filter((p) => p.kind !== 'poi'),
    gates: places.filter((p) => p.isGate),
    transit: places.filter((p) => isPoi(p, 'transit')),
    parking: places.filter((p) => isPoi(p, 'parking')),
  };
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
