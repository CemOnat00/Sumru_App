# T-32: KTÜ Kanuni OSM `entrance=*` / `wheelchair=*` Doluluk Analizi ve EEM/BM POI Hazırlığı

Bu belge, `T-32` kartının iki masa başı çıktısını içerir:
1. KTÜ Kanuni Kampüsü OpenStreetMap (OSM) verisinde `entrance=*` ve `wheelchair=*` etiketlerinin doluluk analizi.
2. 1. dönem tek odak bina olan **Bilgisayar Mühendisliği (`KTU-EEMBM`)** için Ali'nin `T-61` seed betiğine (`supabase/scripts/templates/saha-eem-bm/pois.csv`) hazırlanan hedef POI listesi ve sahada GPS'i alınacak başlangıç noktaları kontrol listesi.

---

## 1. KTÜ Kanuni OSM `entrance=*` ve `wheelchair=*` Doluluk Raporu

Veri kaynağı: `routing/data/ktu-kanuni/{ways,buildings,entrances}.geojson` (13 noktalı KTÜ Kanuni poligonu, Overpass API).

| Katman | Toplam Kayıt | `entrance=*` | `wheelchair=*` (herhangi) | `wheelchair=yes` | Doluluk Değerlendirmesi |
|---|---:|---:|---:|---:|---|
| Yaya yolları (`ways`) | 593 (`1.068` kenar) | — | 1 (%0,2) | 0–1 | Merdiven: 115 yol (%19,4); sayısal `%` eğim: `0` (%0,0); bordür: `0` (%0,0). |
| Adlandırılmış binalar (`buildings`) | 70 | — | 3 (%4,3) | — | Binaların %95,7'sinde erişilebilirlik etiketi yok. |
| Bina girişleri (`entrances`) | 17 | 17 | 7 (%41,2) | 2 (%11,8) | 70 binaya karşılık yalnızca 17 giriş işlenmiş; sadece 2 giriş `wheelchair=yes`. |

### OSM'deki Tüm 17 Bina Girişinin Dökümü (EEM/BM Yakını İşaretli)

| # | Enlem | Boylam | `entrance` | `wheelchair` | `level` | Not / EEM/BM İlişkisi |
|---:|---:|---:|---|---|---|---|
| 1 | `40.993042` | `39.775542` | `main` | **`yes`** | `0` | **KTU-EEMBM Ana ve Erişilebilir Giriş (Zemin Kat)** — `entrances.csv`'de kayıtlı |
| 2 | `40.992519` | `39.774801` | `secondary` | `no` | `3` | **KTU-EEMBM İkincil Giriş (3. Kat)** — `entrances.csv`'de kayıtlı |
| 3 | `40.993045` | `39.775742` | `secondary` | `no` | `-1` | EEM/BM yakın alt kat (-1) girişi — sahada kontrol edilebilir |
| 4 | `40.993198` | `39.775031` | `secondary` | *(boş)* | `1` | EEM/BM / komşu kanat 1. kat girişi — sahada kontrol edilebilir |
| 5 | `40.992908` | `39.774671` | `secondary` | *(boş)* | `3` | EEM/BM batı tarafı 3. kat bağlantısı |
| 6 | `40.993430` | `39.774915` | `main` | *(boş)* | *(boş)* | Komşu bina (Makina tarafı) |
| 7 | `40.993521` | `39.774967` | `main` | *(boş)* | *(boş)* | Komşu bina (Makina tarafı) |
| 8 | `40.992308` | `39.775905` | `secondary` | `no` | `0` | Güney-doğu komşu blok |
| 9 | `40.991453` | `39.775633` | `yes` | *(boş)* | *(boş)* | İİBF / güney blok |
| 10 | `40.991296` | `39.775785` | `yes` | *(boş)* | *(boş)* | İİBF / güney blok |
| 11 | `40.993284` | `39.768323` | `yes` | *(boş)* | *(boş)* | Farabi Hastanesi Acil Giriş |
| 12 | `40.994971` | `39.769567` | `main` | **`yes`** | `0` | Merkez kampüs erişilebilir giriş (Dönem 2) |
| 13 | `40.995574` | `39.769356` | `main` | `limited` | `0` | Merkez kampüs kısıtlı giriş (Dönem 2) |
| 14 | `40.996332` | `39.768153` | `shop` | *(boş)* | `1` | Ticari / sosyal birim |
| 15 | `40.996523` | `39.768349` | `main` | `no` | *(boş)* | Öğrenci İşleri çevresi |
| 16 | `40.996924` | `39.767840` | `yes` | *(boş)* | *(boş)* | Öğrenci İşleri çevresi |
| 17 | `40.996997` | `39.768009` | `main` | *(boş)* | *(boş)* | Öğrenci İşleri çevresi |

**Sonuç:** KTÜ Kanuni kampüsündeki tek `wheelchair=yes` işaretli akademik bina girişi doğrudan 1. dönem odak binamız olan **Bilgisayar Mühendisliği (`KTU-EEMBM`, `40.993042, 39.775542`)** zemin kat girişidir; ancak rampa eğimi, kapı genişliği ve eşik yüksekliği OSM'de kayıtlı olmadığı için sahada doğrulanması zorunludur.

---

## 2. `supabase/scripts/templates/saha-eem-bm/pois.csv` Birleştirilmiş Liste (14 POI)

`main` dalındaki `T-59` saha ölçüm başlangıç noktaları (9 adet) ile EEM/BM iç hedef noktaları (5 adet) tek listede birleştirilmiştir:

- **EEM/BM hedef noktaları (5 adet):**
  - `Elektrik-Elektronik ve Bilgisayar Mühendisliği` (`academic`) → `EEM/BM Ana ve Erişilebilir Giriş (Zemin Kat)`
  - `Bilgisayar Mühendisliği Bölüm Sekreterliği` (`administrative`) → `EEM/BM Ana ve Erişilebilir Giriş (Zemin Kat)`
  - `Bilgisayar Mühendisliği Amfi ve Derslikler` (`academic`) → `EEM/BM Ana ve Erişilebilir Giriş (Zemin Kat)`
  - `EEM/BM Kantini` (`dining`) → `EEM/BM Ana ve Erişilebilir Giriş (Zemin Kat)`
  - `EEM/BM Engelli WC` (`other`, `40.9932133, 39.7749636`) → **`EEM/BM Kuzeybatı Girişi (Zemin Kat)`**
- **Saha ölçümlü dış başlangıç noktaları (9 adet):** `KTÜ C Kapısı`, `KTÜ D Kapısı`, `KTÜ F Kapısı`, `KTÜ Son Durağı (dolmuş)`, `KTÜ İlk Durağı`, `Durak Yanı Otoparkı`, `EEM/BM Batı Otoparkı`, `EEM/BM Güneybatı Otoparkı`, `Katlı Otopark`.

---

## 3. EEM/BM Çevresi OSM Yaya Ağı İzolasyon İncelemesi (28 Aralık 2026)

Aralık 2026 `T-59` saha ölçümünde EEM/BM ana zemin girişinin (`40.993042, 39.775542`) basamaklı ve tüm yaklaşımların merdivenli olduğu saptanmıştır. OSM grafı (`ways.geojson`) incelendiğinde:

| OSM Way ID | Tür (`highway`) | Açıklama | `main_wheelchair_component_id` İçinde mi? |
|---|---|---|---|
| `732302606` | `footway` | Ana giriş önündeki yol (`0 m`) | **Hayır** (`0/4` düğüm, 13 düğümlü merdivenle izole ada) |
| `1536478263` | `footway` | Ana giriş merdiven ön bağlantısı (`6,2 m`) | **Hayır** (`0/3` düğüm, aynı izole ada) |
| `1536478273` | `steps` | Ana giriş önündeki merdiven (`9,3 m`) | Merdiven (geçilemez — OSM'de **mevcut**) |
| `1536478274` | `footway` | Merdiven ötesi kaldırım (`16,3 m`) | **Evet** (`2/2` düğüm — RPC hedefi buraya snap'lemişti) |
| `1536478262` | `footway` | Kuzeybatı girişi önü yolu | **Hayır** (`0/2` düğüm, 2 düğümlü merdivenle izole ada) |
| `1546354805` | `footway` | `-1.` kat yan girişi yolu (`3,5 cm` eşikli) | **Evet** (`2/2` düğüm — dışa açık tek kapı, ama üst katlar merdivenli) |

**Kök neden özeti:** OSM yaya ağında ana giriş ve kuzeybatı girişi için merdiven eksik değildir; ikisi de merdivenlerle ana tekerlekli sandalye bileşeninden zaten izoledir. `T-68` ön raporunun bu girişe "merdivensiz" rota dönmesinin nedeni, RPC'nin hedefi doğrudan `main_wheelchair_component_id` içindeki en yakın kenara (`max_snap_distance_m = 100 m` içinde, kapıdan `16,3 m` uzaktaki merdiven ötesi `osm=1536478274` kenarına) bağlayıp kalan `16,3 m`'yi düz polyline ile kapıya tamamlamasıdır.
