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
`description` biçimi: her bilgi ayrı satırda `Etiket: değer`; etiketler sırayla `Kat`, `Basamak`, `Rampa`,
`Kapı`, gerekirse `Not` ve `Uyarı`. Bina bilgisi sayfası (T-110) bu satırları ayırarak gösterir. Asansör ve
engelli WC açıklamaları (`points.csv`) tek satır kalır, haritada nokta adı olarak kullanılıyor.
Kayıtlı iki giriş (zemin kat ana, 1. kat ikincil) dosyada; yerinde doğrulayın.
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
| Bina girişi | `entrance` | `width_cm` (kapı); koordinat `entrances.csv` ile aynı |

Her satırda kısa `description` zorunlu (1–500 karakter).

## 5. Yaya yolu kontrolü (Burak)

Başlangıç noktalarından EEM/BM erişilebilir girişine giden yollarda merdiven, kaldırım rampası,
eğimi %8'i geçen bölümler ve kapalı yollar işaretlenir. Bunlar bu CSV'lere değil rota grafına
(`routing/`) girer.

## Aralık 2026 turunun notları

- Ölçülen altı girişin hiçbirine sınırlar içinde basamaksız ulaşılamıyor. Ekip kararıyla ana girişin
  `is_accessible` değeri `hayır` oldu, adı "EEM/BM Ana Giriş (Zemin Kat)" olarak değişti. Canlıda
  saha verisinden önce `seed.sql` çalışmalı (ya da eski satır elle yeniden adlandırılmalı); yoksa
  saha verisi ikinci bir ana giriş ekler.
- Kayıtlı iki girişin koordinatı graf düğümüyle aynı kalsın diye OSM'deki gibi bırakıldı; öteki
  dört giriş yeni. Rotada kullanılmaları için grafın yeniden içe aktarılması gerekir.
- `slope_pct`: aynı rampadaki ölçümlerin ortalaması; art arda rampalarda en dik olanınki. F Kapısı
  sol rampasında ölçülen eğim güvenilir olmadığı için yükseklik (27 cm) ve uzunluktan (74 cm)
  hesaplandı.
- **Bina içi asansör T-107 düzeltmesi main'e ve canlıya geçmeden yüklenmemeli.** Eski eşitleme
  fonksiyonu asansörü dışarıdaki merdivenin geçişi sayıyor. Kampüs kapıları `other` kategorisinde
  olduğu için uygulamanın başlangıç listesinde henüz görünmez (liste `transit` ve `parking` alıyor).
- Bina içi asansör ve engelli WC, zemin kat planı OSM bina şekline oturtularak yerleştirildi; kuzeybatı
  rampası fotoğraftaki yerine, 6 basamağın duvar tarafına alındı. Sapma asansörde 3-4 m, ötekilerde 2 m kadar olabilir.
- Kapı ve rampa koordinatları telefon GPS'i ya da haritadan; 5 m doğruluk hepsinde sağlanmadı.
- **Makine kantini rampası `affects_routing=hayır` ile girildi.** Eğimi uygun olduğu için
  `sync_approved_accessibility_points` bu değer olmadan onu 13 m uzaktaki 10 basamaklı merdivenin (kenar 204)
  geçişi sayar ve engelli rotasını yanlışlıkla açar. Bu değer silinmemeli.
- Girişler hem `entrances.csv`'de (rota ve bina sayfası) hem `points.csv`'de (`entrance`: harita, fotoğraf)
  durur. Koordinatları birebir aynı kalmalı: rota ekranı "basamaksız yol yok" uyarısını koordinattan
  bulur. Ölçü değişirse iki dosya birlikte güncellenir. Kantin girişi yalnızca `points.csv`'de (binası kayıtlı değil).
- Fotoğraflar (31 Aralık): 9 rampaya 11, 7 girişe 8 fotoğraf bağlı; yüzler ve plakalar bulanık, konum bilgisi silinmiş.
  Dosyalar canlıdaki `point-photos/saha/2026-12/` klasöründe, repoda değil. Yeni bir ortamda önce dosyalar
  yüklenmeli; yoksa fotoğraf yerine hata görünür. Asansör ve engelli WC'nin fotoğrafı yok.
- Katlı otoparktaki asansör çalışmadığı için girilmedi. Otoparkların hiçbirinde işaretli engelli
  park yeri görülmedi.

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
