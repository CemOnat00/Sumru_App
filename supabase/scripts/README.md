# Saha Verisi ve POI Seed Betiği (`T-61`)

`supabase/scripts/seed_field_data.py`, Burak'ın saha çalışmasından (`T-59` ve `T-32`) gelen CSV veya GeoJSON dosyalarını doğrulayıp KTÜ Kanuni Kampüsü (`ktu-kanuni`) veritabanına tekrar çalıştırılabilir (idempotent) biçimde yükler.

- **Tek kampüs (9 Kasım kararı):** Bölge/kampüs parametresi yoktur; yalnızca dosya adları parametre olarak verilir.
- **Onay durumu:** Ekip tarafından toplanan başlangıç noktaları `status = 'approved'` ve `created_by = NULL` olarak kaydedilir.
- **Demo için sıfırla + yükle:** `--reset` bayrağı başlangıç verilerini tek işlem (`BEGIN ... COMMIT`) içinde temizleyip yeniden yükler.
- **Bina girişleri (`--entrances`):** Girişler bina kodu + etiketle güncellenir, yoksa eklenir (upsert). `--reset` girişleri silmez: rota grafındaki düğümler (`routing.outdoor_nodes.entrance_id`) girişlere bağlıdır. Yeni eklenen bir girişin rotada kullanılması için rota grafının yeniden içe aktarılması (Burak'ın `routing/` hattı) gerekir.

## Kullanım Örnekleri

### 1. Yalnızca doğrulama (`--dry-run`)
```bash
python supabase/scripts/seed_field_data.py \
  --points supabase/scripts/templates/points.example.csv \
  --pois supabase/scripts/templates/pois.example.csv \
  --dry-run
```

### 2. Tekrar çalıştırılabilir SQL dosyası üretme (`--sql-out`)
```bash
python supabase/scripts/seed_field_data.py \
  --entrances path/to/entrances.csv \
  --points path/to/field_points.csv \
  --pois path/to/pois.geojson \
  --reset \
  --sql-out supabase/.temp/field_seed.sql
```

### 3. Doğrudan PostgreSQL / Supabase'e yükleme (`DATABASE_URL`)
```bash
python supabase/scripts/seed_field_data.py \
  --points path/to/field_points.geojson \
  --pois path/to/pois.csv \
  --reset \
  --database-url "$DATABASE_URL"
```

## Beklenen Sütunlar / Özellikler

- **Erişilebilirlik noktaları (`--points`, CSV veya GeoJSON Point FeatureCollection):**
  - Zorunlu: `type` (`ramp | elevator | accessible_wc | accessible_parking | entrance`), `lat`, `lng` (GeoJSON'da `geometry.coordinates = [lng, lat]`), `description` (1–500 karakter).
  - İsteğe bağlı: `slope_pct` (0–100), `width_cm` (> 0), `photo_storage_path` (`point-photos` içindeki yol; birden fazlası `;` ile ayrılır, en çok 5). Betik dosyayı yüklemez, yalnızca bağlar. `affects_routing` (evet/hayır, boşsa evet): `hayır` olan rampa haritada görünür ama rotada geçiş açmaz.
- **Hedef noktalar (`--pois`, CSV veya GeoJSON Point FeatureCollection):**
  - Zorunlu: `name`, `category` (`academic | administrative | library | dining | social | health | sports | transit | parking | other`), `lat`, `lng`.
  - İsteğe bağlı: `building_code` (varsa `buildings.code` eşlenir ve o binanın erişilebilir girişi `default_entrance_id` olarak bağlanır).
  - İsteğe bağlı: `entrance_label` (hedefe hangi girişten gidildiği; `building_code` ile birlikte verilir, o binadaki giriş etiketiyle birebir eşleşmeli, eşleşmezse yükleme hata verip geri alınır).
  - Kampüs kapıları için ayrı kategori yoktur: `other` kullanılır ve adda "Kapı" geçer (ör. "Ana Kapı (Kanuni Bulvarı)"). Duraklar `transit`, otoparklar `parking`.
  - Rota başlangıcı olacak POI'lerin koordinatı yürüme yolunun üstünden (yol kenarı, kapı önü) alınmalıdır; grafa çok uzak kalırsa rota `too_far_from_path` hatası verir.
- **Bina girişleri (`--entrances`, CSV veya GeoJSON Point FeatureCollection):**
  - Zorunlu: `building_code`, `label`, `lat`, `lng` (kapının tam önü), `is_main`, `is_accessible` (`evet/hayır`, `true/false`, `1/0`).
  - İsteğe bağlı: `description` (en fazla 500 karakter). Önerilen biçim: `Kat. Basamak: N. Rampa: var/yok, eğim %X. Kapı genişliği: N cm. Otomatik kapı: evet/hayır.`

Örnek şablon dosyalar: `supabase/scripts/templates/`.
