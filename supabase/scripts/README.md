# Saha Verisi ve POI Seed Betiği (`T-61`)

`supabase/scripts/seed_field_data.py`, Burak'ın saha çalışmasından (`T-59` ve `T-32`) gelen CSV veya GeoJSON dosyalarını doğrulayıp KTÜ Kanuni Kampüsü (`ktu-kanuni`) veritabanına tekrar çalıştırılabilir (idempotent) biçimde yükler.

- **Tek kampüs (9 Kasım kararı):** Bölge/kampüs parametresi yoktur; yalnızca dosya adları parametre olarak verilir.
- **Onay durumu:** Ekip tarafından toplanan başlangıç noktaları `status = 'approved'` ve `created_by = NULL` olarak kaydedilir.
- **Demo için sıfırla + yükle:** `--reset` bayrağı başlangıç verilerini tek işlem (`BEGIN ... COMMIT`) içinde temizleyip yeniden yükler.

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
  - Zorunlu: `type` (`ramp | elevator | accessible_wc | accessible_parking`), `lat`, `lng` (GeoJSON'da `geometry.coordinates = [lng, lat]`), `description` (1–500 karakter).
  - İsteğe bağlı: `slope_pct` (0–100), `width_cm` (> 0), `photo_storage_path`.
- **Hedef noktalar (`--pois`, CSV veya GeoJSON Point FeatureCollection):**
  - Zorunlu: `name`, `category` (`academic | administrative | library | dining | social | health | sports | transit | parking | other`), `lat`, `lng`.
  - İsteğe bağlı: `building_code` (varsa `buildings.code` eşlenir ve o binanın erişilebilir girişi `default_entrance_id` olarak bağlanır).

Örnek şablon dosyalar: `supabase/scripts/templates/`.
