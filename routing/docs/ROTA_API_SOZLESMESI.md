# Sumru Rotalama API Sözleşmesi (`T-67`)

Bu belge, mobil istemcinin (`mobile/`) erişilebilir kampüs rotalama katmanıyla (`public.calculate_route*` Supabase RPC fonksiyonları) kurduğu sözleşmeyi tanımlar.

- **Şema kaynağı:** `supabase/migrations/20261207135052_routing_schema_init.sql`, `20261207135144_routing_rpc_calculate_route.sql`, `20261217120000_t66_t67_cost_function_and_route_api.sql`
- **Erişim modeli:** Tüm rota RPC fonksiyonları giriş gerektirmez (`anon` ve `authenticated` çağırabilir). `SECURITY DEFINER` olarak çalışır; ham `routing.*` graf tabloları RLS ile kapalıdır.
- **Profil adları (`T-103` ile birebir):**
  - `'hareket_kisitli'` — Merdivensiz, TS 9111 eğim/genişlik/bordür eşikli, onaylı rampa/asansör destekli erişilebilir rota (varsayılan).
  - `'standart'` — En kısa yaya mesafesi (merdiven dahil).
  - `'gorme_engelli'` — Dönem 2 (`T-83`) kapsamındadır; Dönem 1'de `22023` (`route.error.invalid_profile`) döner.
- **Sesli yönlendirme notu:** Dönem 1 prototipinde tam sesli adım adım yönlendirme yoktur (`voice_guidance: false`). Buna karşın tüm `written_steps[*].instruction` metinleri ekran okuyucu (TalkBack / VoiceOver) uyumlu, kısaltmasız (`metre`, `yüzde`) ve sesle okunabilir biçimde üretilir.

---

## 1. RPC Fonksiyonları

### 1.1. Koordinattan Koordinata Rota — `calculate_route`

Kullanıcının güncel konumundan (veya haritadan seçilen başlangıçtan) hedef koordinata rota hesaplar.

| Parametre | SQL Tipi | Zorunlu | Varsayılan | Açıklama |
|---|---|---|---|---|
| `p_campus_slug` | `TEXT` | Evet | — | Kampüs kodu (`'ktu-kanuni'`) |
| `p_start_lat` | `DOUBLE PRECISION` | Evet | — | Başlangıç enlemi (WGS84) |
| `p_start_lng` | `DOUBLE PRECISION` | Evet | — | Başlangıç boylamı (WGS84) |
| `p_end_lat` | `DOUBLE PRECISION` | Evet | — | Hedef enlemi (WGS84) |
| `p_end_lng` | `DOUBLE PRECISION` | Evet | — | Hedef boylamı (WGS84) |
| `p_profile` | `TEXT` | Hayır | `'hareket_kisitli'` | `'hareket_kisitli' \| 'standart'` |

```ts
const { data, error } = await supabase.rpc('calculate_route', {
  p_campus_slug: 'ktu-kanuni',
  p_start_lat: 40.9978019,
  p_start_lng: 39.7707182,
  p_end_lat: 40.993042,
  p_end_lng: 39.775542,
  p_profile: 'hareket_kisitli',
});
```

---

### 1.2. Başlangıç Koordinatından Hedef POI'ye Rota — `calculate_route_to_poi`

Mobil rota ekranının ana hedef seçim akışıdır. `public.pois` tablosundaki hedef POI için profile uygun girişi otomatik seçer:
- `hareket_kisitli`: Önce POI'nin erişilebilir varsayılan girişi (`default_entrance_id` ve `is_accessible = true`), yoksa bağlı binanın erişilebilir girişi (`public.building_entrances`), o da yoksa POI konumu.
- `standart`: Önce `default_entrance_id`, yoksa bağlı binanın ana girişi (`is_main = true`), o da yoksa POI konumu.

| Parametre | SQL Tipi | Zorunlu | Varsayılan | Açıklama |
|---|---|---|---|---|
| `p_campus_slug` | `TEXT` | Evet | — | Kampüs kodu (`'ktu-kanuni'`) |
| `p_start_lat` | `DOUBLE PRECISION` | Evet | — | Başlangıç enlemi |
| `p_start_lng` | `DOUBLE PRECISION` | Evet | — | Başlangıç boylamı |
| `p_poi_id` | `UUID` | Evet | — | `public.pois.id` |
| `p_profile` | `TEXT` | Hayır | `'hareket_kisitli'` | `'hareket_kisitli' \| 'standart'` |

```ts
const { data, error } = await supabase.rpc('calculate_route_to_poi', {
  p_campus_slug: 'ktu-kanuni',
  p_start_lat: userLocation.latitude,
  p_start_lng: userLocation.longitude,
  p_poi_id: selectedPoi.id,
  p_profile: userProfile,
});
```

---

### 1.3. Bina Kodundan Bina Koduna Rota — `calculate_route_between_buildings`

Test, demo ve hızlı bina-bina rota seçimi için `public.buildings.code` değerleriyle (`KTU-REK`, `KTU-EEMBM`, `KTU-KUT`, `KTU-FRB`, `KTU-OGR`) rota hesaplar. Profile göre erişilebilir girişi veya ana girişi otomatik seçer.

| Parametre | SQL Tipi | Zorunlu | Varsayılan | Açıklama |
|---|---|---|---|---|
| `p_campus_slug` | `TEXT` | Evet | — | Kampüs kodu (`'ktu-kanuni'`) |
| `p_start_building_code` | `TEXT` | Evet | — | Başlangıç bina kodu (örn. `'KTU-REK'`) |
| `p_end_building_code` | `TEXT` | Evet | — | Hedef bina kodu (örn. `'KTU-EEMBM'`) |
| `p_profile` | `TEXT` | Hayır | `'hareket_kisitli'` | `'hareket_kisitli' \| 'standart'` |

```ts
const { data, error } = await supabase.rpc('calculate_route_between_buildings', {
  p_campus_slug: 'ktu-kanuni',
  p_start_building_code: 'KTU-REK',
  p_end_building_code: 'KTU-EEMBM',
  p_profile: 'hareket_kisitli',
});
```

---

## 2. Dönüş Şeması (TypeScript)

Üç RPC fonksiyonunun tamamı aynı `RouteResponse` JSON yapısını döner. `polyline` dizisi `mobile/src/components/map/types.ts` içindeki `MapCoordinate` tipiyle birebir uyumludur ve kullanıcının gerçek başlangıç konumundan başlayıp hedef konumda biter.

```ts
export type RouteProfile = 'hareket_kisitli' | 'standart';

export type RouteTurnCode =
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
  | 'route.step.ramp'
  | 'route.step.elevator'
  | 'route.step.arrive'
  | 'route.step.already_at_destination';

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export interface RouteEndpointMeta {
  latitude: number;
  longitude: number;
  edge_id: number;
  edge_fraction: number; // 0..1 arası kenar izdüşüm oranı
  snap_distance_m: number;
  snapped_point: MapCoordinate;
  // Bina veya POI RPC'lerinde dolu gelir:
  name?: string;
  code?: string;
  building_id?: string | null;
  poi_id?: string;
  category?: string;
  entrance_id?: string | null;
  entrance_label?: string | null;
  entrance_is_accessible?: boolean | null;
}

export interface RouteImportantPoint {
  type: 'ramp' | 'elevator' | 'entrance';
  label: string;
  point_id?: string | null;
  entrance_id?: string | null;
  is_accessible?: boolean | null;
  slope_pct?: number | null;
  location: MapCoordinate;
}

export interface RouteStep {
  step_no: number;
  turn: RouteTurnCode;
  instruction_key: RouteInstructionKey;
  instruction_params: {
    start_label?: string | null;
    destination?: string | null;
    entrance_label?: string | null;
    entrance_is_accessible?: boolean | null;
    turn?: RouteTurnCode;
    highway_key?: string | null;
    road_name?: string | null;
    distance_m?: number;
    is_steps?: boolean;
    accessibility_feature?: 'ramp' | 'elevator' | null;
    slope_pct?: number | null;
  };
  /** Ekran okuyucu ve yedek gösterim için sesle okunabilir Türkçe metin */
  instruction: string;
  distance_m: number;
  highway: string | null;
  highway_key: string | null;
  road_name: string | null;
  is_steps: boolean;
  accessibility_feature: 'ramp' | 'elevator' | null;
  accessibility_point_id: string | null;
  slope_pct: number | null;
  location: MapCoordinate;
}

export interface RouteSummary {
  total_distance_m: number;
  estimated_duration_min: number;
  segment_count: number;
  written_step_count: number;
  steps_segments_count: number;
  ramps_count: number;
  elevators_count: number;
  max_slope_pct: number | null;
  polyline_points_count: number;
}

export interface RouteResponse {
  campus_slug: string;
  profile: RouteProfile;
  voice_guidance: false;
  already_at_destination: boolean;
  start: RouteEndpointMeta;
  end: RouteEndpointMeta;
  summary: RouteSummary;
  important_points: RouteImportantPoint[];
  written_steps: RouteStep[];
  polyline: MapCoordinate[];
  geojson: {
    type: 'FeatureCollection';
    features: Array<{
      type: 'Feature';
      properties: {
        seq: number;
        edge_id: number;
        name: string | null;
        highway: string;
        is_steps: boolean;
        slope_pct: number | null;
        accessibility_point_id: string | null;
        length_m: number;
        profile: RouteProfile;
      };
      geometry: {
        type: 'LineString';
        coordinates: Array<[number, number]>;
      };
    }>;
  };
}
```

---

## 3. i18n Adım Anahtarları (`mobile/src/i18n/locales/tr.json` İçin)

Mobil uygulama, proje kuralı gereği kullanıcıya gösterilecek metinleri `instruction_key` + `instruction_params` üzerinden çeviri dosyasından üretir; `instruction` alanı yedek (fallback) olarak kullanılır.

| `instruction_key` | Kullanılan Parametreler | Örnek Türkçe Ekran Okuyucu Metni |
|---|---|---|
| `route.step.start` | `start_label`, `highway_key`, `road_name`, `distance_m`, `is_steps` | `Rektörlük yakınından başlayın, yaya yolu boyunca yaklaşık 120 metre ilerleyin.` |
| `route.step.straight` | `highway_key`, `road_name`, `distance_m`, `is_steps` | `Kampüs içi yol boyunca düz 85 metre devam edin.` |
| `route.step.turn` | `turn`, `highway_key`, `road_name`, `distance_m`, `is_steps` | `Sağa dönün ve yaya yolu boyunca 60 metre ilerleyin.` |
| `route.step.ramp` | `turn`, `road_name`, `distance_m`, `slope_pct` | `Erişilebilir rampa üzerinden düz 18 metre ilerleyin (Kütüphane yan rampası), eğim yaklaşık yüzde 5.` |
| `route.step.elevator` | `turn`, `road_name` | `Asansörü kullanın (Mühendislik dış asansörü).` |
| `route.step.arrive` | `destination`, `entrance_label`, `entrance_is_accessible` | `Hedefe ulaştınız: Rektörlük, Erişilebilir Giriş.` |
| `route.step.already_at_destination` | `destination`, `entrance_label` | `Zaten hedef noktasındasınız: Rektörlük, Erişilebilir Giriş.` |

### Desteklenen `highway_key` Değerleri
`ramp`, `elevator`, `footway`, `pedestrian`, `path`, `steps`, `service`, `residential`, `living_street`, `unclassified`, `tertiary`, `track`, `cycleway`.

### Desteklenen `turn` Değerleri
`start`, `straight`, `slight_right`, `right`, `sharp_right`, `slight_left`, `left`, `sharp_left`, `arrive`.

---

## 4. Hata Kodları ve Makine Okunur Anahtarlar (`error.details`)

Supabase PostgREST hata nesnesinde Postgres `DETAIL` alanı `error.details` olarak döner. Mobil istemci Türkçe hata metnini ayrıştırmak yerine doğrudan `error.details` anahtarını i18n sözlüğüne eşlemelidir:

| `error.code` (SQLSTATE) | `error.details` (Sabit Anahtar) | Neden / İstemci Davranışı |
|---|---|---|
| `22023` | `route.error.invalid_profile` | Desteklenmeyen veya boş profil adı (ör. Dönem 1'de `gorme_engelli`). |
| `22023` | `route.error.invalid_coordinates` | `NULL`, `NaN` veya WGS84 aralığı dışındaki enlem/boylam. |
| `22023` | `route.error.campus_not_found` | Geçersiz `p_campus_slug` veya kampüsün rota grafı henüz yüklenmemiş. |
| `22023` | `route.error.out_of_campus` | Başlangıç veya hedef konumu `public.campuses.boundary` poligonu dışında. |
| `22023` | `route.error.too_far_from_path` | Başlangıç veya hedef en yakın yaya yoluna ayarlı sınırdan (`max_snap_distance_m`, varsayılan 100 m) uzak. |
| `P0002` | `route.error.building_not_found` | `calculate_route_between_buildings` için geçersiz bina kodu. |
| `P0002` | `route.error.poi_not_found` | `calculate_route_to_poi` için geçersiz veya bu kampüse ait olmayan `p_poi_id`. |
| `P0002` | `route.error.no_route` | İki nokta arasında seçili profille erişilebilir bağlantı yolu bulunamadı (ör. tüm geçişler merdiven veya tek yönlü engel). |

```ts
// Örnek istemci hata eşlemesi
const errorKey =
  typeof error?.details === 'string' && error.details.startsWith('route.error.')
    ? error.details
    : 'route.error.unknown';
```

---

## 5. Maliyet Fonksiyonu ve Onaylı Rampa Entegrasyonu (`T-66`)

- **Profil eşikleri:** `routing/config/thresholds_ts9111.json` içindeki `profiles.hareket_kisitli` ve `profiles.standart` bloklarında tanımlıdır; `routing.campus_graph_meta.thresholds_config` üzerinden veritabanına aktarılır.
- **Onaylı rampalar (`T-66` / `T-107`):** `public.accessibility_points` tablosunda `status = 'approved'`, `type = 'ramp'` ve **`slope_pct IS NOT NULL`** (eğimi ölçülmüş) olan dış mekân rampa kayıtları otomatik tetikleyici (`trg_accessibility_points_sync_routing`) ve `routing.recompute_edge_costs(...)` ile `routing.outdoor_edges` tablosuna doğrulanmış geçiş kenarı olarak işlenir (`pending`/`rejected` noktalar, eğimi boş rampalar ve bina içi `elevator` kayıtları dış yol ağına baypas eklemez).
- **Duyarlılık analizi:** `python routing/scripts/sensitivity_analysis.py` komutu eşikleri kod değiştirmeden `-20%`, `0%`, `+20%` ölçekleyerek geri alınan (rollback) işlem içinde rota farklarını raporlar.
