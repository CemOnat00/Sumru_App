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

## 2. `supabase/scripts/templates/saha-eem-bm/pois.csv` Ön Dolumu

Ali'nin `saha-eem-bm/README.md` §3 kurallarına birebir uygun olarak, `KTU-EEMBM` binası içindeki temel hedef noktalar `pois.csv` dosyasına eklenmiş ve tamamı `EEM/BM Ana ve Erişilebilir Giriş (Zemin Kat)` girişine bağlanmıştır (bina içi yönlendirme 1. dönemde olmadığı için rota doğrudan bu erişilebilir girişe gider):

- `Elektrik-Elektronik ve Bilgisayar Mühendisliği` (`academic`)
- `Bilgisayar Mühendisliği Bölüm Sekreterliği` (`administrative`)
- `Bilgisayar Mühendisliği Amfi ve Derslikler` (`academic`)
- `EEM/BM Kantini` (`dining`)
- `EEM/BM Engelli WC` (`other`)

### Sahada GPS'i Alınıp `pois.csv`'ye Eklenecek Dış Başlangıç Noktaları (Kontrol Listesi)

Koordinat uydurulmaması için aşağıdaki dış başlangıç noktaları sahada (`< 5 m` GPS doğruluğuyla, yaya yolu üzerinden) alınıp `pois.csv`'ye eklenecektir (`building_code` ve `entrance_label` boş bırakılır):

| Planlanan Ad | `category` | Sahada Alınacak Konum Notu |
|---|---|---|
| `Ana Kapı (A Kapısı)` | `other` | Kampüs ana yaya giriş yolu üzeri |
| `EEM/BM Yakın Otobüs Durağı (otobüs)` | `transit` | Milli Egemenlik Cd. üzerindeki en yakın durak |
| `EEM/BM Yakın Dolmuş Durağı (dolmuş)` | `transit` | Kampüs içi en yakın dolmuş iniş noktası |
| `EEM/BM Otoparkı` | `parking` | Bina zemin girişine en yakın otopark yaya bağlantısı |
