# Sumru Backend API ve Storage Sözleşmesi (`supabase/`)

Bu belge, mobil istemcinin (`mobile/`) Supabase PostgREST, RPC ve Storage katmanlarıyla kurduğu sözleşmeyi tanımlar.

- **Şema kaynağı:** `supabase/migrations/`
- **Erişim modeli:** Harita ve nokta okuma giriş gerektirmez (`anon`). Nokta ekleme, fotoğraf yükleme ve oy verme giriş gerektirir (`authenticated`).
- **Ortam değişkenleri:** İstemcide yalnızca `EXPO_PUBLIC_SUPABASE_URL` ve publishable/anon anahtar kullanılır. `service_role` / `sb_secret_` anahtarı istemciye asla girmez.

---

## 1. Harita Görünümündeki Noktalar — `points_in_bbox` (RPC)

Harita ekranında görünen dikdörtgen alandaki (`bounding box`) erişilebilirlik noktalarını PostGIS GIST indeksiyle getirir. `SECURITY INVOKER` olarak çalışır; RLS kurallarını uygular (`anon` yalnız `pending` ve `approved` noktaları görür).

### Parametreler

| Parametre | SQL Tipi | Zorunlu | Açıklama |
|---|---|---|---|
| `min_lng` | `DOUBLE PRECISION` | Evet | Sol (batı) boylam (WGS84 / SRID 4326) |
| `min_lat` | `DOUBLE PRECISION` | Evet | Alt (güney) enlem |
| `max_lng` | `DOUBLE PRECISION` | Evet | Sağ (doğu) boylam |
| `max_lat` | `DOUBLE PRECISION` | Evet | Üst (kuzey) enlem |
| `point_types` | `TEXT[]` | Hayır (`NULL`) | Tür filtresi: `'ramp' \| 'elevator' \| 'accessible_wc' \| 'accessible_parking' \| 'entrance'` |

### Dönüş Şeması (TypeScript)

```ts
export type AccessibilityPointType =
  | 'ramp'
  | 'elevator'
  | 'accessible_wc'
  | 'accessible_parking'
  | 'entrance'; // bina girişi; yalnızca ekip verisi, create_accessibility_point kabul etmez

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
```

### Örnek Çağrı (`supabase-js`)

```ts
const { data, error } = await supabase.rpc('points_in_bbox', {
  min_lng: 39.763,
  min_lat: 40.99,
  max_lng: 39.782,
  max_lat: 41.001,
  point_types: null, // veya ['ramp', 'elevator']
});
```

---

## 2. Tek Nokta Detayı — `get_point_detail` (RPC)

Seçilen erişilebilirlik noktasının tüm bilgilerini, fotoğraflarını (kronolojik sırada JSON dizisi) ve doğrulama oy sayılarını tek sorguda döner. `SECURITY INVOKER` olarak çalışır; erişim izni olmayan (ör. `anon` için `rejected`) kayıtlar boş dizi döner.

### Parametreler

| Parametre | SQL Tipi | Zorunlu | Açıklama |
|---|---|---|---|
| `p_point_id` | `UUID` | Evet | `accessibility_points.id` |

### Dönüş Şeması (TypeScript)

```ts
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
```

### Örnek Çağrı (`supabase-js`)

```ts
const { data, error } = await supabase
  .rpc('get_point_detail', { p_point_id: pointId })
  .maybeSingle();
```

---

## 3. Fotoğraf Depolama — `point-photos` (Supabase Storage)

### Bucket Ayarları

| Ayar | Değer |
|---|---|
| Bucket ID | `point-photos` |
| Erişim (`public`) | `true` (herkes okuyabilir) |
| Azami dosya boyutu | `5 MB` (`5242880` bayt) |
| İzinli MIME türleri | `image/jpeg`, `image/png`, `image/webp` |

### Klasör ve Yetki Kuralları (`storage.objects` RLS)

- **Yol kuralı:** `{user_id}/{point_id}/{dosya_adi}.jpg`
  - İlk klasör segmenti (`(storage.foldername(name))[1]`) mutlaka giriş yapan kullanıcının `auth.uid()` değeriyle eşleşmelidir; aksi hâlde `INSERT` reddedilir.
- **Okuma (`SELECT`):** `anon` ve `authenticated` tüm `point-photos` nesnelerini okuyabilir.
- **Yükleme (`INSERT`):** Yalnızca `authenticated` kullanıcı kendi `{user_id}/` klasörüne yükleyebilir.
- **Güncelleme / Silme (`UPDATE`, `DELETE`):** Yalnızca dosya sahibi (`{user_id}/` klasörü) veya `moderator` rolü.
- **İstemci tarafı küçültme önerisi:** Mobil bağlantıda hız ve depolama kotası için fotoğraf yüklemeden önce en uzun kenarı en fazla `1600 px`, JPEG kalitesi `0.8` olacak şekilde küçültülmesi önerilir (sunucu üst sınırı 5 MB'tır).

### Fotoğraf URL'si Üretme

`get_point_detail` içindeki her `photo.storage_path` değeri için:

```ts
const { data } = supabase.storage
  .from('point-photos')
  .getPublicUrl(photo.storage_path);
// data.publicUrl -> Image source uri
```

### Fotoğraf Yükleme Akışı (Girişli Kullanıcı — `T-56`)

1. İsteğe bağlı ön kontrol: `check_nearby_points` ile aynı türden yakın kayıt varsa kullanıcıya uyarı gösterilir.
2. `create_accessibility_point` RPC'si çağrılır (`status: 'pending'` olarak kaydedilir) ve dönen `point.id` alınır.
3. Fotoğraf `point-photos` bucket'ına `${user.id}/${point.id}/${Date.now()}.jpg` yoluyla yüklenir (`contentType: 'image/jpeg'`).
4. Yükleme başarılıysa `attach_point_photo(p_point_id, p_storage_path)` RPC'si ile `public.point_photos` kaydı bağlanır (nokta başına en fazla 5 fotoğraf).

---

## 3.1. Yakın / Yinelenen Nokta Kontrolü — `check_nearby_points` (RPC)

Belirli bir konumun yakınında (varsayılan `15 m`, üst sınır `200 m`) aynı türden `pending` veya `approved` bir nokta olup olmadığını mesafeye göre sıralı (en fazla 5 kayıt) döner. `SECURITY INVOKER` olarak çalışır.

```ts
export interface NearbyPointRow {
  id: string;
  type: AccessibilityPointType;
  lat: number;
  lng: number;
  description: string;
  status: 'pending' | 'approved';
  distance_m: number;
}

const { data, error } = await supabase.rpc('check_nearby_points', {
  p_type: 'ramp',
  p_lat: 40.995,
  p_lng: 39.771,
  p_radius_m: 15,
});
```

---

## 3.2. Yeni Nokta Ekleme — `create_accessibility_point` (RPC)

Girişli kullanıcı (`authenticated`) için KTÜ kampüsü içinde yeni erişilebilirlik noktasını `"pending"` durumunda oluşturur. Açıklama zorunludur (1–500 karakter).

| Parametre | SQL Tipi | Zorunlu | Varsayılan | Açıklama |
|---|---|---|---|---|
| `p_type` | `TEXT` | Evet | — | `'ramp' \| 'elevator' \| 'accessible_wc' \| 'accessible_parking'` |
| `p_lat` | `DOUBLE PRECISION` | Evet | — | Enlem (WGS84) |
| `p_lng` | `DOUBLE PRECISION` | Evet | — | Boylam (WGS84) |
| `p_description` | `TEXT` | Evet | — | Boş olamaz, en fazla 500 karakter |
| `p_slope_pct` | `NUMERIC` | Hayır | `NULL` | 0–100 arası eğim (%) |
| `p_width_cm` | `NUMERIC` | Hayır | `NULL` | > 0 genişlik (cm) |
| `p_campus_slug` | `TEXT` | Hayır | `'ktu-kanuni'` | Kampüs kısa adı |
| `p_confirm_duplicate` | `BOOLEAN` | Hayır | `FALSE` | `FALSE` iken yakın kayıt varsa `23505` (`point.error.nearby_duplicate`) döner |
| `p_duplicate_radius_m` | `DOUBLE PRECISION` | Hayır | `15.0` | Yinelenen kayıt tarama yarıçapı (metre) |

- **Günlük sınır:** Moderatör olmayan kullanıcılar son 24 saatte en fazla `20` nokta ekleyebilir (`P0001`, `point.error.daily_limit_exceeded`).

```ts
const { data, error } = await supabase
  .rpc('create_accessibility_point', {
    p_type: 'ramp',
    p_lat: 40.995,
    p_lng: 39.771,
    p_description: 'Kütüphane yan giriş rampası, korkuluklu.',
    p_slope_pct: 6.5,
    p_width_cm: 120,
    p_confirm_duplicate: false,
  })
  .single();
```

---

## 3.3. Fotoğraf Kaydı Bağlama — `attach_point_photo` (RPC)

Storage'a yüklenmiş bir fotoğrafı `public.point_photos` tablosuna bağlar. `{user_id}/{point_id}/` klasör kuralını, dosya uzantısını (`jpg/jpeg/png/webp`) ve nokta başına en fazla 5 fotoğraf sınırını doğrular.

```ts
const { data, error } = await supabase
  .rpc('attach_point_photo', {
    p_point_id: point.id,
    p_storage_path: `${user.id}/${point.id}/${Date.now()}.jpg`,
  })
  .single();
```

---

## 4. Doğrudan Okunabilir Referans Tabloları (PostgREST)

Aşağıdaki tablolarda `lat` ve `lng` sütunları `DOUBLE PRECISION GENERATED ALWAYS ... STORED` olarak tanımlıdır; istemcinin PostGIS WKB çözümlemesi yapmasına gerek yoktur:

- `public.campuses` (`id`, `slug`, `name`, `boundary`, `center`)
- `public.buildings` (`id`, `campus_id`, `name`, `code`, `lat`, `lng`)
- `public.building_entrances` (`id`, `building_id`, `label`, `is_main`, `is_accessible`, `description`, `lat`, `lng`)
- `public.pois` (`id`, `campus_id`, `building_id`, `default_entrance_id`, `name`, `category`, `lat`, `lng`)

---

## 5. Önemli Hata Kodları (İstemci Eşlemesi İçin)

| Postgres `code` | `details` / Kaynak | İstemci Davranışı (i18n anahtarıyla gösterilir) |
|---|---|---|
| `23514` | `point.error.outside_campus` (`enforce_point_within_campus` tetikleyicisi) | Seçilen konum kampüs sınırı dışında; kullanıcıya kampüs içi konum seçmesi bildirilir. Eşleme `details` anahtarıyla yapılır: tetikleyici adı yanıtta yer almaz. |
| `23514` | `point.error.description_required` / `description_too_long` | Açıklama boş olamaz (1–500 karakter). |
| `23514` | `photo.error.max_photos_reached` / `invalid_extension` / `invalid_folder` | Nokta başına en fazla 5 fotoğraf; yalnızca JPEG/PNG/WebP. |
| `23514` | `prevent_verification_target_change` | Oy kaydında `point_id`/`user_id` değiştirilemez. |
| `23505` | `point.error.nearby_duplicate` | Aynı türden yakın bir nokta zaten var; `check_nearby_points` gösterilip kullanıcı onaylarsa `p_confirm_duplicate: true` ile tekrar denenir. |
| `23505` | `verifications_unique_user_point` | Kullanıcı bu noktaya daha önce oy vermiş. |
| `P0001` | `point.error.daily_limit_exceeded` | Günlük nokta ekleme sınırına (20) ulaşıldı. |
| `42501` | `point.error.auth_required` / RLS ihlali | Giriş gerekli veya bu işlem için yetki yok. |
| `22023` | `point.error.invalid_type` / `invalid_coordinates` / `campus_not_found` | Geçersiz girdi parametresi. |
