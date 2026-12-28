# Saha formu: EEM/BM (KTU-EEMBM) ve ona giden yollar

Cem'in mobil MVP ihtiyaç listesine göre hazırlandı. Sahada bu üç CSV'ye satır eklenir, sonra
`seed_field_data.py` ile doğrulanıp yüklenir. Biçim `../*.example.csv` ile aynıdır, sütunlar
için `../../README.md`.

Doldurmadan önce:
- Koordinatlar ondalık derece, nokta ile (`40.9930420`). Telefonun GPS doğruluğu 5 m'nin altına
  inince alın.
- Fotoğraflarda kişi yüzü ve araç plakası olmasın. Her giriş ve önemli nokta için 1–3 fotoğraf.
  Dosya adını satırdaki etikete/açıklamaya göre verin; Storage yolu yükleme sırasında
  `photo_storage_path` sütununa yazılır.
- `DOĞRULANACAK` yazan satırlar OSM'den gelir; yerinde kontrol edip açıklamadaki `?` yerlerini
  doldurun ve `DOĞRULANACAK (OSM).` önekini silin.

## 1. Rota başlangıç noktaları → `pois.csv`

| Ne | `category` | Ad kuralı | Not |
|---|---|---|---|
| Kampüs giriş kapıları (ana + yaya) | `other` | Adda "Kapı" geçer: `Ana Kapı (…)`, `… Yaya Kapısı` | Ayrı kategori açılmadı |
| EEM/BM'ye en yakın otobüs ve dolmuş durakları | `transit` | `… Durağı (otobüs)` / `(dolmuş)` | |
| EEM/BM'ye en yakın otoparklar | `parking` | `… Otoparkı` | Engelli park yeri ayrıca `points.csv`'ye |

Koordinat yürüme yolunun üstünden alınır (yol kenarı, kapı önü). Grafa çok uzak kalan nokta
rotada `too_far_from_path` hatası verir. `building_code` ve `entrance_label` boş bırakılır.

## 2. EEM/BM girişleri → `entrances.csv`

Bütün girişler: `label`, kapının tam önündeki `lat`/`lng`, `is_main`, `is_accessible`.
`description` biçimi: `Kat. Basamak: N. Rampa: var/yok, eğim %X. Kapı genişliği: N cm. Otomatik kapı: evet/hayır.`
Kayıtlı iki giriş (zemin kat ana + erişilebilir, 3. kat ikincil) dosyada; yerinde doğrulayın.
Etiket değişirse eski satır güncellenmez, yeni giriş eklenir: mevcut etiketleri olduğu gibi
bırakın ya da değişikliği Ali'ye bildirin.

## 3. EEM/BM içindeki hedefler → `pois.csv` (`building_code=KTU-EEMBM`)

| Ne | `category` |
|---|---|
| Amfiler ve büyük derslikler | `academic` |
| Bölüm sekreterliği | `administrative` |
| Kantin | `dining` |
| Engelli WC | `other` (ayrıca `points.csv`'ye `accessible_wc`) |

Bina içi yönlendirme yok; rota girişe gider. Her hedef için hangi girişten gidildiğini
`entrance_label` sütununa `entrances.csv`'deki etiketle birebir yazın. Koordinat olarak
hedefin bulunduğu kanadın girişe yakın dış noktası yeterli.

## 4. Erişilebilirlik noktaları → `points.csv`

EEM/BM çevresi ve başlangıç noktalarından binaya giden hat boyunca:

| Ne | `type` | Zorunlu ek |
|---|---|---|
| Rampa | `ramp` | `slope_pct` (en az iki ölçümün ortalaması), `width_cm` |
| Asansör | `elevator` | `width_cm` (kapı) |
| Engelli WC | `accessible_wc` | `width_cm` (kapı) |
| Engelli park yeri | `accessible_parking` | |

Her satırda kısa `description` zorunlu (1–500 karakter).

## 5. Yaya yolu kontrolü (Burak)

Başlangıç noktalarından EEM/BM erişilebilir girişine giden yollarda merdiven, kaldırım rampası,
eğimi %8'i geçen bölümler ve kapalı yollar işaretlenir. Bunlar bu CSV'lere değil rota grafına
(`routing/`) girer.

## Yükleme

```bash
python supabase/scripts/seed_field_data.py \
  --entrances supabase/scripts/templates/saha-eem-bm/entrances.csv \
  --pois supabase/scripts/templates/saha-eem-bm/pois.csv \
  --points supabase/scripts/templates/saha-eem-bm/points.csv \
  --dry-run
```

`--dry-run` hatasız geçince `--reset --sql-out` ile SQL üretilir, PR'a eklenir; canlıya
uygulandıktan sonra Cem'e haber verilir.
