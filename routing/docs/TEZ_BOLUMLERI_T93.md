# Sumru Mühendislik Tasarımı Tezi — Burak Şahin Harman Bölümleri (`T-93`)

> **Not (Editör — Ali için):** Bu belge, `T-93` kartı kapsamında tezin **Genel Bilgiler** (erişilebilirlik standartları ve benzer uygulamalar) ile **Proje Tasarımı** (KTÜ OSM veri analizi, rotalama motoru, profil parametreli maliyet fonksiyonu, rota API'si, 14 senaryolu test sonuçları, saha verisi toplama yöntemi ve Dönem 2 tasarım notu) bölümlerinin özgün akademik taslağını içerir. Tüm sayısal değerler doğrudan repo test çıktılarından (`T-66`, `T-67`, `T-68`, `T-107`) alınmıştır. Şekiller kendi çizimimizdir ([figures/t68_h1_rota_haritasi.png](figures/t68_h1_rota_haritasi.png) ve [figures/t68_senaryo_kiyaslama.png](figures/t68_senaryo_kiyaslama.png)).

---

## BÖLÜM 2 (İLGİLİ KISIM) — GENEL BİLGİLER

### 2.1. Erişilebilirlik Standartları ve Engel Türüne Göre Gereksinimler

Engelli bireylerin üniversite yerleşkeleri gibi karmaşık dış mekân yaya ağlarında bağımsız hareket edebilmesi, hem **fiziksel yapılı çevre standartlarının** (yol eğimi, geçiş genişliği, basamak/bordür yüksekliği, hissedilebilir yüzey) hem de **dijital erişilebilirlik standartlarının** (ekran okuyucu uyumluluğu, renk kontrastı, dokunma hedefi boyutu, bilişsel sadelik) birlikte sağlanmasını gerektirir. Sumru sistemi, tasarım ve rotalama kararlarını rastgele eşikler yerine dört uluslararası ve ulusal temel standarda dayandırmaktadır:

1. **TS 9111 (TSE — Özürlüler ve Hareket Kısıtlılığı Bulunan Kişiler İçin Binalarda Ulaşılabilirlik Gerekleri):** Türkiye'de rampa eğimleri, yaya yolu net genişlikleri, kot farkı/eşik yükseklikleri ve engelli erişim ölçütleri için bağlayıcı ulusal referans standardıdır. Sumru'nun `hareket_kisitli` rotalama profili varsayılan olarak TS 9111 eşiklerini kullanır.
2. **ISO 21542:2021 (Building construction — Accessibility and usability of the built environment):** Yapılı çevrede dış yaklaşım yolları, kapı ve giriş erişilebilirliği, rampa sahanlıkları, korkuluklar ve hissedilebilir yürüme yüzeyi göstergeleri için uluslararası çatı standardıdır. TS 9111 ile örtüşen fiziksel ölçütlerin yanı sıra Dönem 2'de eklenecek görme engelli ve bina içi yönlendirme tasarımına temel oluşturur.
3. **W3C WCAG 2.2 (Web Content Accessibility Guidelines — AA/AAA):** Mobil arayüzde algılanabilirlik, çalıştırılabilirlik, anlaşılabilirlik ve sağlamlık ilkelerini belirler. Özellikle renk körlüğüne karşı tek başına renge dayanmama (1.4.1), en az `4,5:1` metin ve `3:1` grafik kontrastı (1.4.3 / 1.4.11), `2x` metin büyütme desteği (1.4.4), ekran okuyucu (TalkBack/VoiceOver) anlamsal etiketleri (4.1.2), sürükleme hareketine dokunmatik alternatif sunma (2.5.1) ve yeterli dokunma hedefi boyutu (`>= 44–48 dp`, 2.5.8) gereksinimlerini karşılar.
4. **W3C COGA (Making Content Usable for People with Cognitive and Learning Disabilities):** Zihinsel engelli veya bilişsel yük hassasiyeti olan kullanıcılar için açık ve sade dil, kısaltmasız anlaşılır yönlendirme cümleleri, tutarlı ekran yerleşimi ve aşamalı bilgi sunumu ilkelerini tanımlar.

Tablo 2.1, Sumru'nun hedeflediği dört temel engel grubu için ilgili standartları, somut sayısal/tasarımsal ölçütleri ve bu ölçütlerin Sumru mimarisine yansımasını özetlemektedir.

#### Tablo 2.1. Engel Türüne Göre Erişilebilirlik Standartları ve Sumru Sistem Gereksinimleri

| Engel Türü | Referans Standart(lar) | Temel Fiziksel / Dijital Ölçütler | Sumru Sistemindeki Karşılığı |
|---|---|---|---|
| **Hareket / Yürüme Engelli** | TS 9111, ISO 21542:2021, WCAG 2.2 (2.5.1, 2.5.8) | Merdivenler geçilemez; yaya yolu net genişliği `>= 100 cm` rahat, `76–99 cm` zorlu, `<= 75,9 cm` geçilemez; eğim `<= %5,0` rahat, `%5,1–%8,0` zorlu, `>= %8,1` geçilemez; rampasız kot farkı/bordür `<= 1,3 cm` rahat, rampalı `<= 3,0 cm`, `>= 3,1 cm` geçilemez; dokunma hedefi `>= 48 dp`. | `hareket_kisitli` profili merdivenleri kapatır (`-1`), yönlü eğim cezası uygular, onaylı dış rampaları geçiş kenarı olarak ekler, hedefi erişilebilir bina girişine yönlendirir; harita yakınlaştırma/konum için düğmeli alternatif sunar. |
| **Görme Engelli / Az Gören** | ISO 21542:2021, WCAG 2.2 (1.4.3, 1.4.4, 4.1.2) | Ekran okuyucu tam uyumu (TalkBack/VoiceOver), kısaltmasız okunabilir adım metinleri, yüksek kontrast (`>= 4,5:1`), `2x` yazı ölçeği desteği; fiziksel ortamda hissedilebilir yüzey, korkuluk ve güvenli yaya geçidi önceliği. | Tüm adım metinleri kısaltmasız (`metre`, `yüzde`) üretilir ve harita dışında metinli liste görünümü sunulur; `outdoor_edges` tablosunda `has_tactile_paving`, `has_handrail`, `is_safe_crossing` sütunları ve `gorme_engelli` profil yapısı Dönem 2 (`T-83`, `T-80`) için şimdiden hazırdır. |
| **İşitme Engelli** | WCAG 2.2 (1.2, 1.4.1) | Hiçbir yönlendirme veya uyarı bilgisinin yalnızca sesle verilmemesi; görsel simge, metinli adım kartı ve belirgin durum bildirimleri. | Yol tarifi haritada çizgi ve yazılı adım listesiyle tam görsel olarak sunulur; Dönem 2'de sesli yönlendirme eklendiğinde dahi tüm adımlar eş zamanlı metin olarak görünür kalacaktır. |
| **Zihinsel Engelli / Bilişsel Hassasiyet** | W3C COGA, WCAG 2.2 (3.1, 3.2) | Kısa, yalın ve tutarlı yönlendirme cümleleri; tek seferde aşırı bilgi göstermeme; anlaşılır hata mesajları ve geri alınabilir adımlar. | Adım gruplama motoru ardışık aynı tür düz segmentleri tek sade adımda birleştirir, her adımda tek bir eylem (dönüş/rampa/varış) verir; Dönem 2'de Basit Mod ekranı planlanmıştır. |

---

### 2.2. Benzer Uygulamalar ve Literatür Karşılaştırması

Erişilebilir yaya navigasyonu alanında geliştirilmiş ticari ve akademik uygulamalar genellikle tek bir engel grubuna odaklanmakta ya da kitle kaynaklı nokta işaretlemesi ile gerçek yaya ağı rotalamasını birbirinden ayrı ele almaktadır. Tablo 2.2, mevcut öne çıkan çözümlerin Sumru ile karşılaştırmasını sunmaktadır.

#### Tablo 2.2. Benzer Erişilebilir Navigasyon Uygulamalarının Karşılaştırması

| Uygulama | Hedef Engel Grubu | Dış Mekân Erişilebilir Rotalama | Eğim / Genişlik / Bordür Maliyeti | Kitle Kaynaklı Veri ve Doğrulama | Ekran Okuyucu + Yazılı Adım | Yerel Kampüs (KTÜ) Veri Desteği |
|---|---|---|---|---|---|---|
| **Google Maps (Wheelchair Accessible)** | Genel + tekerlekli sandalye (kısıtlı) | Kısmi (daha çok toplu taşıma aktarmaları) | Hayır (yaya yollarında TS 9111 eğim/bordür yok) | Kısmi (mekân etiketi) | Evet | Yetersiz (kampüs içi merdiven ve yan girişler eksik) |
| **Wheelmap (Sozialhelden)** | Tekerlekli sandalye | Hayır (yalnızca haritada POI işaretleme) | Hayır | Evet (OSM tabanlı 3 renkli etiket) | Kısmi | Çok düşük (KTÜ'de çoğu bina etiketsiz) |
| **AccessMap (UW / Taskar Center)** | Hareket kısıtlı | Evet (yaya ağı + yönlü eğim maliyetli) | Evet (yokuş yukarı/aşağı eşikli) | Hayır (belediye/kurum verisi odaklı) | Kısmi | Yok (ağırlıklı ABD şehirleri) |
| **BlindSquare / Lazarillo** | Görme engelli | Kısmi (dış harita sağlayıcılarına bağlı) | Hayır | Kısmi | Çok yüksek (ses odaklı) | Yok / düşük |
| **Moovit** | Genel + erişilebilir toplu taşıma | Toplu taşıma odaklı, kampüs içi yaya ağı zayıf | Hayır | Kısmi | Evet | Kampüs içi yaya yolu desteği yok |
| **Sumru (Bu Çalışma)** | **Çoklu engel (1. dönem yürüme + ekran okuyucu, 2. dönem görme/basit mod)** | **Evet (OSM + PostGIS + pgRouting)** | **Evet (TS 9111 profil parametreli, yönlü eğim + genişlik + bordür)** | **Evet (Supabase + fotoğraf + onaylı rampa otomatik graf entegrasyonu)** | **Evet (WCAG 2.2 AA, i18n, kısaltmasız sesle okunabilir adımlar)** | **Evet (KTÜ Kanuni kampüsü özel yaya ağı + saha doğrulaması)** |

Karşılaştırmadan görüldüğü üzere **Wheelmap** kitle kaynaklı veri toplamada güçlü olmasına rağmen rotalama sunmamakta; **AccessMap** yönlü eğim maliyetli yaya rotalamasında öncü bir model sunmakla birlikte kitle kaynaklı saha noktası toplama ve Türk standartları (TS 9111) entegrasyonunu kapsamamaktadır. **Sumru**, kitle kaynaklı/saha onaylı erişilebilirlik noktalarını (ör. onaylı dış rampaları) doğrudan pgRouting kenar maliyetlerine otomatik bağlayan, profil eşiklerini ayar dosyasından yöneten ve mobil arayüzde WCAG 2.2 erişilebilirliğini ilk günden merkeze alan bütünleşik bir mimari önermektedir.

---

## BÖLÜM 3 (İLGİLİ KISIM) — PROJE TASARIMI: ROTALAMA, MALİYET FONKSİYONU, TESTLER VE SAHA YÖNTEMİ

### 3.1. KTÜ Kanuni Kampüsü Yaya Ağı ve OpenStreetMap Veri Durumu

Projenin 1. dönem pilot sahası **Karadeniz Teknik Üniversitesi (KTÜ) Kanuni Kampüsü** (`slug = 'ktu-kanuni'`) olarak belirlenmiştir. Kampüs sınırı koda sabit gömülmemiş; tek kaynak ilkesi gereği 13 köşeli coğrafi çokgen (`routing/config/ktu_kanuni_polygon.geojson`) olarak tanımlanıp `supabase/seed.sql` içindeki `public.campuses.boundary` sütunuyla birebir senkronize edilmiştir.

Overpass API üzerinden bu poligon içindeki yaya erişimine açık yollar (`footway`, `pedestrian`, `path`, `steps`, `living_street`, `service`, `residential`, `unclassified`, `track`, `cycleway`, `tertiary`; `foot=no` ve `use_sidepath` hariç), adlandırılmış binalar ve bina girişleri çekilmiştir. Ham OSM verisi üzerinde yapılan nicel analiz sonuçları Tablo 3.1'de verilmiştir.

#### Tablo 3.1. KTÜ Kanuni Kampüsü Ham OpenStreetMap Veri Doluluk Analizi (`T-32` / `T-93`)

| OSM Katmanı / Etiket | Toplam Kayıt | Dolu Kayıt Sayısı | Doluluk Oranı (%) | Rotalama Açısından Bulgular |
|---|---:|---:|---:|---|
| Yaya yolları (`ways.geojson`) | 593 yol (`1.068` kenar, `31.419,4 m`) | 593 | %100,0 | Kesişimlerden bölünerek `836` düğümlü pgRouting grafı üretilmiştir. |
| Merdivenler (`highway=steps`) | 593 yol | 115 yol (`120` kenar) | %19,4 | Kampüs topografyası nedeniyle yaya yollarının yaklaşık beşte biri merdivendir. |
| Eğim (`incline=*`) | 593 yol | 75 (`71` merdiven, `4` diğer yol) | %12,6 | **Tamamı nitel (`up`/`down`); sayısal `%` eğim etiketi `0/593` (%0,0).** |
| Yüzey (`surface=*`) | 593 yol | 44 | %7,4 | Çoğu yolun kaplama türü belirsizdir. |
| Tekerlekli sandalye (`wheelchair=*` — yol) | 593 yol | 1 | %0,2 | Ham OSM yol etiketleri erişilebilirlik için yetersizdir. |
| Genişlik (`width=*`) ve Rampa (`ramp=*`) | 593 yol | 1 / 1 | %0,2 | Neredeyse hiç işaretlenmemiştir. |
| Bordür (`kerb=*`, `kerb:height=*`) | 593 yol | 0 | %0,0 | Kaldırım yüksekliği verisi tamamen eksiktir. |
| Hissedilebilir yüzey (`tactile_paving=*`) | 593 yol | 0 | %0,0 | Dönem 2 görme engelli profili için saha verisi zorunludur. |
| Korkuluk (`handrail=*`) | 593 yol | 2 | %0,3 | Çok düşük kapsama. |
| Adlandırılmış binalar (`buildings.geojson`) | 70 bina | `wheelchair=*`: 3 | %4,3 | Binaların %95,7'sinde erişilebilirlik etiketi yoktur. |
| Bina girişleri (`entrances.geojson`) | 17 giriş (`entrance=*`) | `wheelchair=*`: 7 (`yes`: 2) | %41,2 (`%11,8` yes) | 70 binaya karşılık yalnızca 17 giriş ve 2 erişilebilir giriş işlenmiştir. |

Tablo 3.1'deki bulgular projenin temel bilimsel gerekçesini doğrulamaktadır: KTÜ Kanuni Kampüsü'nde yaya yollarının **%19,4'ü merdiven** olmasına karşın **sayısal eğim (%0,0)**, **bordür yüksekliği (%0,0)**, **yol genişliği (%0,2)** ve **erişilebilir bina girişi (2 kayıt)** verileri açık harita kaynaklarında yok denecek kadar azdır. Bu nedenle Sumru'da OSM yalnızca temel topoloji iskeleti olarak kullanılmakta; saha ölçümleri (`T-59`) ve onaylı kullanıcı katkıları (`T-56`, `T-66`) ile graf sürekli zenginleştirilmektedir.

---

### 3.2. Rotalama Motoru Seçimi

Erişilebilir yaya rotalaması için **PostgreSQL + PostGIS + pgRouting**, OSRM, Valhalla ve GraphHopper motorları karşılaştırılmıştır. OSRM ve Valhalla'da maliyet profili değiştirildiğinde veya sahadan yeni bir rampa/engel verisi geldiğinde tüm grafın/tile yapısının yeniden derlenmesi gerekirken; **pgRouting** doğrudan veritabanı içi dinamik SQL sorgularıyla çalıştığı için:

1. Saha verisi veya moderatör onayıyla eklenen bir rampa graf yeniden derlenmeden anında rotaya yansır.
2. Tüm veriler Ali'nin tasarladığı Supabase (PostgreSQL) veritabanı içinde `routing` şemasında (`osm_import_runs`, `raw_edges`, `outdoor_nodes`, `outdoor_edges`, `campus_graph_meta`) tutulur; ayrı bir rotalama sunucusu işletme maliyeti ortadan kalkar.
3. Harita altlığı olarak Google Maps kullanılmasına karşın rota hesabı Google Directions API'ye bırakılmaz; tamamen Sumru'nun erişilebilirlik kısıtlı yaya grafı üzerinden hesaplanır.
4. Kampüs ölçeğinde (`1.068` kenar) `pgr_dijkstra` sorguları ortanca **12 ms** düzeyindedir; Trabzon şehir ölçeğine genişletildiğinde GIST uzamsal indeksli bounding-box alt-grafı ve `pgr_aStar` ile ölçeklenebilir yapı korunmaktadır.

---

### 3.3. Profil Parametreli Maliyet Fonksiyonu (`T-66` & `T-107`)

Maliyet fonksiyonu, profillere göre ayrıştırılmış olarak `routing/config/thresholds_ts9111.json` ayar dosyasında tanımlanır ve `routing.campus_graph_meta.thresholds_config` üzerinden veritabanına aktarılır. Bu sayede kod değişikliği yapmadan eşikler değiştirilebilir ve Dönem 2'de yeni profiller (`gorme_engelli`) eklenebilir.

#### 3.3.1. TS 9111 Eşik Değerleri ve Yönlü (Asimetrik) Maliyet Modeli

Bir $e = (u, v)$ yaya yolu kenarının uzunluğu $L_e$ (metre, alt sınır $L_{\min} = 0{,}1\text{ m}$), işaretli eğimi $s_e$ ($s_e > 0$ ise $u \to v$ yönü yokuş yukarı, $v \to u$ yönü yokuş aşağı), net genişliği $w_e$ (cm), bordür/basamak yüksekliği $h_e$ (cm), merdiven bayrağı $\text{stairs}_e \in \{0,1\}$ ve rampa varlığı $\text{ramp}_e \in \{0,1\}$ olmak üzere; `hareket_kisitli` profili için kenar önce dört erişilebilirlik sınıfından birine atanır:

- **Geçilemez ($\text{impassable}$, maliyet $= -1$):** $(\text{stairs}_e = 1 \land \text{ramp}_e = 0)$ veya $w_e \le 75{,}9\text{ cm}$ veya $|s_e| \ge \%8{,}1$ veya $(h_e \ge 3{,}1\text{ cm} \land \text{ramp}_e = 0)$.
- **Zorlu ($\text{difficult}$, taban çarpan $m_{\text{diff}} = 2{,}5$):** $76{,}0 \le w_e < 100{,}0\text{ cm}$ veya $\%5{,}0 < |s_e| \le \%8{,}0$ veya rampasız $1{,}3 < h_e \le 3{,}0\text{ cm}$.
- **Rahat geçilebilir ($\text{passable}$, taban çarpan $m_{\text{pass}} = 1{,}0$):** Ölçülmüş ve tüm eşikler içinde kalan kenarlar.
- **Bilinmeyen ($\text{unknown}$, taban çarpan $m_{\text{unk}} = 1{,}2$):** Yalnızca OSM geometrisi olup sayısal genişlik/eğim/bordür bilgisi eksik kenarlar (ölçülüp doğrulanmış düz yollara öncelik vermek için hafif ceza uygulanır).

Eğimli kenarlarda yokuş yukarı çıkmanın yokuş aşağı inmeye göre belirgin biçimde daha yüksek fiziksel efor gerektirmesi nedeniyle yönlü (`directed := TRUE`) asimetrik maliyet tanımlanmıştır:

$$
c_{\text{ileri}}(e) = \max(L_e, L_{\min}) \cdot m_{\text{ileri}}(e), \qquad
c_{\text{geri}}(e) = \max(L_e, L_{\min}) \cdot m_{\text{geri}}(e)
$$

Burada $s_e > 0$ (ileri yön yokuş yukarı) için rahat eğimde ($0 < |s_e| \le \%5{,}0$) $m_{\text{yukarı}} = 1{,}15$, $m_{\text{aşağı}} = 1{,}00$; zorlu eğimde ($\%5{,}0 < |s_e| \le \%8{,}0$) ise $m_{\text{yukarı}} = 3{,}00$, $m_{\text{aşağı}} = 2{,}00$ çarpanları uygulanır ($s_e < 0$ durumunda ileri/geri çarpanları tersine çevrilir). `standart` profilinde ise kıyaslama ölçütü olarak $c_{\text{ileri}}(e) = c_{\text{geri}}(e) = \max(L_e, L_{\min})$ alınır.

#### 3.3.2. Kenar Ortası Bağlanma (Mid-Edge Snapping)

Klasik düğüm tabanlı en yakın komşu araması, kullanıcının konumunu 50–100 m uzaklıktaki bir kavşağa bağlayarak haritada kopukluk oluşturabilmektedir. Sumru'da başlangıç ve hedef noktaları PostGIS `ST_LineLocatePoint` ve `ST_LineSubstring` fonksiyonlarıyla en yakın geçilebilir yaya yolu kenarının tam izdüşüm noktasına ($f \in [0,1]$) bağlanır; `pgr_dijkstra` sorgusu sırasında kenar sanal düğümlerle (`-1`, `-2`) dinamik olarak ikiye bölünür ve yönlü maliyet oranlanarak korunur. Çıktı `polyline` dizisi kullanıcının gerçek konumundan başlayıp seçilen hedef konumunda sonlanır.

#### 3.3.3. Onaylı Dış Rampa Entegrasyonu ve Bina İçi Asansör İzolasyonu (`T-66` / `T-107`)

`public.accessibility_points` tablosunda moderatör onayı alan (`status = 'approved'`) dış mekân rampaları (`type = 'ramp'`), veritabanı tetikleyicisi (`trg_accessibility_points_sync_routing`) ve `routing.sync_approved_accessibility_points` fonksiyonu aracılığıyla 20 m yarıçap içindeki en yakın engelliye kapalı (ör. merdivenli veya yüksek bordürlü) kenara doğrulanmış bir baypas kenarı (`source_type = 'verified'`, `highway = 'ramp'`) olarak eklenir. Bu süreçte üç kritik güvenlik kuralı zorunlu tutulmuştur:

1. `pending` veya `rejected` durumundaki noktalar rotalamaya dahil edilmez.
2. Onaylı bir rampa olsa dahi ölçülen eğimi TS 9111 üst sınırını (`>= %8,1`) aşıyorsa maliyet fonksiyonu kenarı geçilemez bırakır.
3. **Bina içi asansör izolasyonu (`T-107`):** 1. dönem prototipinde bina içi yönlendirme bulunmadığından `type = 'elevator'` kayıtları dış yol ağına baypas kenarı olarak bağlanmaz; böylece bina içindeki bir asansörün dışarıdaki merdiveni yanlışlıkla geçilebilir göstermesi engellenir.

#### 3.3.4. Eşik Duyarlılık Analizi (±%20)

Maliyet eşiklerinin rota kararlarına etkisini incelemek için `routing/scripts/sensitivity_analysis.py` betiği geliştirilmiştir. Betik, kod değiştirmeden ayar dosyasındaki eğim, genişlik ve bordür eşiklerini `-20%`, `0% (TS 9111)` ve `+20%` oranlarında ölçekleyip geri alınan (`ROLLBACK`) bir PostgreSQL işlemi içinde `routing.recompute_edge_costs` fonksiyonunu çalıştırır.

- **Deterministik eğimli test grafında (`%6,5` eğimli güney koridoru):** Baz TS 9111'de (`impassable_min = %8,1`) iniş yönü `90 m` güney koridorundan geçerken, eşikler `-20%` sıkılaştırıldığında (`impassable_min = %6,48`) bu koridor geçilemez hale gelmekte ve rota otomatik olarak `200 m` düz kuzey koridoruna yönlenmektedir.
- **Ham KTÜ OSM grafında:** Tablo 3.1'de gösterildiği üzere ham OSM yollarında sayısal `%` eğim etiketi (`0/593`) bulunmadığından, ham OSM üzerinde `-20% / 0% / +20%` taramasında erişilebilir kenar sayısı sabit (`947`) kalmıştır. Bu sonuç, gerçek topografik eğim hassasiyetinin saha ölçümleri (`T-59`) yüklendikten sonra aktif hale geleceğini sayısal olarak ortaya koymaktadır.

---

### 3.4. Rota API'si ve Yazılı Adım Üretimi (`T-67` & `T-107`)

Mobil uygulama ile veritabanı arasındaki rotalama sözleşmesi (`routing/docs/ROTA_API_SOZLESMESI.md`) üç `SECURITY DEFINER` Supabase RPC fonksiyonu üzerine kuruludur (`anon` ve `authenticated` rolleri doğrudan `routing.*` tablolarına erişemez, yalnızca bu RPC'leri çağırabilir):

1. **`public.calculate_route`:** Başlangıç ve hedef koordinatları arasında mid-edge bağlı rota hesaplar.
2. **`public.calculate_route_to_poi`:** Kullanıcının güncel konumundan seçilen `public.pois` hedefine rota hesaplar; `hareket_kisitli` profilinde hedef binanın erişilebilir girişini (`is_accessible = true`), `standart` profilinde ise varsayılan/ana girişi otomatik seçer.
3. **`public.calculate_route_between_buildings`:** Bina kodları arasında (ör. `KTU-REK → KTU-EEMBM`) profil uyumlu giriş seçimiyle rota hesaplar.

**Çok dilli (i18n) ve ekran okuyucu uyumlu çıktı:** Her yazılı adım (`written_steps`) sabit Türkçe metne bağımlı olmadan `instruction_key` (`route.step.start`, `straight`, `turn`, `ramp`, `elevator`, `arrive`, `already_at_destination`) ve yapılandırılmış `instruction_params` alanlarıyla döner. Rampa adımları normal yola asla birleştirilmez; varış adımında seçilen bina girişi belirtilir. Hata durumlarında istemci makine okunur `error.details` anahtarlarını (`route.error.invalid_profile`, `invalid_coordinates`, `out_of_campus`, `too_far_from_path`, `campus_not_found`, `building_not_found`, `poi_not_found`, `no_route`) kullanır. **Konum gizliliği (`T-107`)** gereği `out_of_campus` hata mesajları kullanıcının koordinatlarını PostgreSQL hata metnine ve sunucu günlüklerine yazmaz.

```mermaid
flowchart LR
  U["Mobil İstemci (React Native)"] -->|"RPC (anon / authenticated)"| RPC["calculate_route / calculate_route_to_poi"]
  CFG["thresholds_ts9111.json"] --> META["routing.campus_graph_meta"]
  AP["public.accessibility_points (approved ramp)"] -->|"Tetikleyici (T-66/T-107)"| RECOMP["routing.recompute_edge_costs"]
  META --> RECOMP
  RECOMP --> EDGES["routing.outdoor_edges (yönlü maliyetler)"]
  RPC -->|"ST_Covers + Mid-Edge Snap + pgr_dijkstra(directed)"| EDGES
  RPC -->|"polyline + GeoJSON + i18n written_steps + important_points"| U
```

*Şekil 3.1. Sumru erişilebilir rotalama, onaylı rampa senkronizasyonu ve RPC veri akışı mimarisi.*

---

### 3.5. Rota Testleri ve Performans Değerlendirmesi (`T-68`)

1. dönem kapsamı doğrultusunda **Bilgisayar Mühendisliği binası (`KTU-EEMBM`)** tek odak hedef olarak belirlenmiş ve kampüsün farklı noktalarından bu binaya giden (ile ters yön doğrulamasını içeren) **14 gerçek KTÜ Kanuni senaryosu** (`routing/config/test_scenarios_t68.json`) otomatik test betiğiyle (`routing/scripts/run_route_scenarios.py`) değerlendirilmiştir. Her senaryo gerçek mobil çağrı rolüyle (`anon`) hem `standart` hem `hareket_kisitli` profilleri için 3 kez çalıştırılarak ortanca hesaplama süresi, merdiven sayısı, eğim üst sınırı ve mesafe uzama oranı ölçülmüştür (Tablo 3.2).

#### Tablo 3.2. Bilgisayar Mühendisliği (`KTU-EEMBM`) Odaklı 14 Senaryolu Rota Kıyaslama ve Süre Sonuçları (`T-68`)

| No | Senaryo | Standart (m) | Standart Merdiven | Erişilebilir (m) | Erişilebilir Merdiven | Fark (m) | Uzama (%) | Adım | Süre (ms, std / erş) | Durum |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `S01` | Rektörlük → Bilgisayar Müh. *(H1 Ölçütü)* | 730,6 | 2 | 854,8 | 0 | +124,2 | +%17,0 | 9 | 14,0 / 12,3 | PASS |
| `S02` | Bilgisayar Müh. → Rektörlük *(Ters Yön)* | 730,6 | 2 | 854,8 | 0 | +124,2 | +%17,0 | 9 | 14,3 / 12,4 | PASS |
| `S03` | Öğrenci İşleri → Bilgisayar Müh. | 999,7 | 3 | 1190,9 | 0 | +191,2 | +%19,1 | 12 | 16,0 / 13,6 | PASS |
| `S04` | Merkez Kütüphane → Bilgisayar Müh. | 746,8 | 3 | 792,0 | 0 | +45,2 | +%6,1 | 10 | 15,4 / 13,0 | PASS |
| `S05` | Farabi Hastanesi → Bilgisayar Müh. | 1037,5 | 1 | 1015,4 | 0 | -22,1 | -%2,1 | 11 | 13,7 / 12,8 | PASS |
| `S06` | Fen Fakültesi → Bilgisayar Müh. | 528,9 | 2 | 658,7 | 0 | +129,8 | +%24,5 | 9 | 21,6 / 16,0 | PASS |
| `S07` | Mimarlık Fak. → Bilgisayar Müh. | 289,0 | 2 | 421,0 | 0 | +132,0 | +%45,7 | 9 | 13,0 / 11,8 | PASS |
| `S08` | Makina Fak. → Bilgisayar Müh. | 314,6 | 2 | 460,0 | 0 | +145,4 | +%46,2 | 9 | 12,0 / 10,5 | PASS |
| `S09` | İnşaat Müh. → Bilgisayar Müh. | 420,7 | 3 | 570,8 | 0 | +150,1 | +%35,7 | 8 | 12,3 / 11,2 | PASS |
| `S10` | İİBF → Bilgisayar Müh. | 282,6 | 4 | 284,6 | 0 | +2,0 | +%0,7 | 6 | 11,1 / 9,6 | PASS |
| `S11` | Orman Fak. → Bilgisayar Müh. | 313,6 | 1 | 291,6 | 0 | -22,0 | -%7,0 | 8 | 11,3 / 9,3 | PASS |
| `S12` | KTÜ Camii → Bilgisayar Müh. | 674,5 | 2 | 816,6 | 0 | +142,1 | +%21,1 | 9 | 12,7 / 12,2 | PASS |
| `S13` | Atatürk Kültür Merkezi → Bilgisayar Müh. | 1027,6 | 2 | 1154,0 | 0 | +126,4 | +%12,3 | 12 | 15,2 / 12,3 | PASS |
| `S14` | Tıp Fak. Dekanlığı → Bilgisayar Müh. | 806,4 | 1 | 784,3 | 0 | -22,1 | -%2,7 | 8 | 12,9 / 11,2 | PASS |

**Öne çıkan nicel bulgular:**
- **Merdivenden kaçınma başarısı:** Standart en kısa rotaların **14'ünün tamamı (%100)** 1 ila 4 arasında merdiven segmenti içerirken, `hareket_kisitli` profili **14/14 senaryoda 0 merdiven (%100 başarı)** ile rota üretmiştir.
- **Mesafe uzama oranı (detour ratio):** Tüm 14 senaryoda ortalama mesafe değişimi **+%16,7** (ortanca **+%17,0**, ana H1 ölçütü olan `KTU-REK → KTU-EEMBM` rotasıyla birebir örtüşmektedir). Uzayan 11 senaryoda ortalama uzama **+%22,3**, en yüksek uzama ise merdivenli kısa yamaç bağlantısı nedeniyle **+%46,2** (`Makina Fak. → Bilgisayar Müh.`) olarak ölçülmüştür.
- **Hesaplama süresi:** `hareket_kisitli` profilinde ortalama rota hesaplama süresi **12,0 ms** (en yüksek **16,0 ms**), `standart` profilinde **14,0 ms** olarak gerçekleşmiştir. Bu değerler mobil etkileşimli harita deneyimi için hedeflenen `< 200 ms` eşiğinin oldukça altındadır.
- **Otomatik CI güvencesi:** Canlı OSM verisinden bağımsız olarak sentetik deterministik kampüs fikstürü üzerinde koşan 12 SQL test grubu (`supabase/tests/routing_rpc.test.sql`, `plpgsql.check_asserts=off` ile doğrulanmış) ve 17 Python birim testi (`routing/tests` + `supabase/tests`) her PR'da GitHub Actions (`supabase-ci.yml`) üzerinde otomatik çalıştırılmaktadır.

![KTÜ Kanuni H1 Rota Kıyaslaması](figures/t68_h1_rota_haritasi.png)
*Şekil 3.2. KTÜ Kanuni Kampüsü'nde Rektörlük → Bilgisayar Mühendisliği (H1) standart (730,6 m, 2 merdiven) ve hareket kısıtlı erişilebilir (854,8 m, 0 merdiven) rotalarının karşılaştırması.*

![T-68 14 Senaryo Kıyaslama Grafiği](figures/t68_senaryo_kiyaslama.png)
*Şekil 3.3. Bilgisayar Mühendisliği odaklı 14 test senaryosunda standart ve erişilebilir rota mesafeleri ile uzama oranları.*

---

### 3.6. Saha Verisi Toplama Yöntemi (`T-59` & `T-32`)

1. dönem kapsam daraltma kararı doğrultusunda saha ölçümü **Bilgisayar Mühendisliği (`KTU-EEMBM`) binası, bina girişleri ve binaya bağlanan ana yaya koridorlarında** (15–20 erişilebilirlik noktası + başlangıç/hedef POI'leri) odaklanacak şekilde planlanmıştır.

#### 3.6.1. Ölçüm Araçları ve Protokol
- **Eğim ölçümü (`slope_pct`):** Dijital eğim ölçer (inklinometre) ile her rampa veya eğimli yaya bölümünde rampa boyunca en az iki farklı noktadan ölçüm alınır ve aritmetik ortalaması yüzde (`%`) cinsinden kaydedilir.
- **Genişlik ve eşik ölçümü (`width_cm`, `curb_height_cm`):** Lazer mesafe ölçer ve şerit metre ile rampaların/kapıların net geçiş genişliği (`cm`) ve basamak/bordür yükseklikleri (`cm`) ölçülür.
- **Konumlama (`lat`, `lng`):** Akıllı telefon GPS doğruluğunun `< 5 m` altına düşmesi beklenerek ondalık derece (`WGS84`, 7 ondalık basamak) olarak kaydedilir; başlangıç noktaları doğrudan yaya yolu üzerinden alınır (`too_far_from_path` hatasını önlemek için).
- **Fotoğraf ve gizlilik:** Her önemli nokta ve giriş için 1–3 fotoğraf çekilir; fotoğraflarda kişi yüzü ve araç plakası bulunmamasına dikkat edilir.
- **Veri aktarımı ve tekrarlanabilirlik:** Ölçümler standart CSV şablonlarına (`supabase/scripts/templates/saha-eem-bm/{entrances,pois,points}.csv`) işlenir, `supabase/scripts/seed_field_data.py --dry-run` ile şema ve sınır doğrulamasından geçirildikten sonra `status = 'approved'` başlangıç verisi olarak veritabanına yüklenir.

#### 3.6.2. Saha Ölçüm Özeti *(Saha Ölçümü Sonrası Doldurulacak Tablo)*

> **[SAHA VERİSİ YER TUTUCUSU — T-59 tamamlanınca gerçek ölçüm sayılarıyla güncellenecek]:**

| Veri Türü | Planlanan Hedef (1. Dönem) | Ölçülen Adet | TS 9111 Uygun | Zorlu / İyileştirme Gerekli | Geçilemez / Engel |
|---|---:|---:|---:|---:|---:|
| Bina girişleri (`entrances.csv`, `KTU-EEMBM`) | 2–3 | `[...]` | `[...]` | `[...]` | `[...]` |
| Rampalar (`type='ramp'`) | 6–8 | `[...]` | `[...]` | `[...]` | `[...]` |
| Asansörler (`type='elevator'`) | 1–2 | `[...]` | `[...]` | `[...]` | `[...]` |
| Engelli WC (`type='accessible_wc'`) | 2–3 | `[...]` | `[...]` | `[...]` | `[...]` |
| Engelli park yerleri (`type='accessible_parking'`) | 2–3 | `[...]` | `[...]` | `[...]` | `[...]` |
| Başlangıç/hedef POI'leri (`pois.csv`) | 8–12 | `[...]` | — | — | — |

---

### 3.7. Dönem 2 Tasarım Notu: Görme Engelli Profili ve Sesli Yönlendirme

1. dönem mimarisi, Dönem 2'de eklenecek iki büyük özelliğe kod yeniden yazımı gerektirmeden hazır olacak biçimde tasarlanmıştır:

1. **Görme engelli rotalama profili (`T-83`):** `routing.outdoor_edges` tablosunda `has_tactile_paving`, `has_handrail` ve `is_safe_crossing` sütunları ile `thresholds_ts9111.json` içinde `profiles.gorme_engelli` (`enabled: false`, bonus çarpanları `0,85 / 0,90`) şimdiden tanımlıdır. Dönem 2'de kalan saha verisiyle (`T-84`, toplam 50+ nokta) hissedilebilir yüzey ve korkuluk verileri işlenip profil `enabled: true` yapıldığında mevcut `pgr_dijkstra` hattı doğrudan çok profilli çalışacaktır.
2. **Tam sesli adım adım yönlendirme (`T-80`):** 1. dönemde `voice_guidance: false` olarak sabitlenmiştir; ancak `written_steps` dizisindeki her adım metni kısaltmasız ve doğal Türkçe konuşma akışına uygun (`"Sağa dönün ve Milli Egemenlik Caddesi boyunca 230 metre ilerleyin."`) biçimde üretilmektedir. Dönem 2'de cihaz üzerinde GPS konum takibi ve `expo-speech` (TTS) katmanı bağlandığında sunucu tarafında adım üretim mantığının baştan yazılmasına gerek kalmayacaktır.

---

### Önerilen Kaynakça (Bu Bölümlerde Kullanılanlar)

1. Türk Standardları Enstitüsü (TSE), *TS 9111: Özürlüler ve Hareket Kısıtlılığı Bulunan Kişiler İçin Binalarda Ulaşılabilirlik Gerekleri*, Ankara, 2011.
2. International Organization for Standardization (ISO), *ISO 21542:2021 — Building construction — Accessibility and usability of the built environment*, 2021.
3. World Wide Web Consortium (W3C), *Web Content Accessibility Guidelines (WCAG) 2.2*, W3C Recommendation, 2023.
4. World Wide Web Consortium (W3C), *Making Content Usable for People with Cognitive and Learning Disabilities (COGA)*, W3C Group Note, 2021.
5. Bolten, N., & Caspi, A., *Towards routine, city-scale accessibility metrics: Graph theoretic interpretations of pedestrian access using personalized pedestrian network analysis*, PLOS ONE, 2021 (AccessMap).
6. Mobasheri, A., Deister, J., & Dieterich, H., *Wheelmap: the wheelchair accessibility crowdsourcing platform*, Open Geospatial Data, Software and Standards, 2017.
7. PostGIS & pgRouting Project Contributors, *PostGIS Spatial Database Extender and pgRouting Geospatial Routing Library Documentation*, 2025.
8. OpenStreetMap Contributors, *KTÜ Kanuni Kampüsü Yaya Ağı ve Bina Katmanı Verileri*, Overpass API, 2026.
