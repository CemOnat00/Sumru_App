# Sumru Rota Test Raporu (`T-68` — Bilgisayar Mühendisliği Odaklı 14 Senaryo Kıyaslaması — HAM OSM ÖN ÖLÇÜMÜ)

> **UYARI (28 Aralık 2026 — `T-59` Saha Doğrulama Bulgusu):** Aralık 2026 saha ölçümü (`PR #39`), EEM/BM zemin kat ana girişinin önünde `15,5 cm` basamak bulunduğunu ve girişe ulaşan tüm yollarda merdiven olduğunu ortaya koymuştur. Yapılan graf incelemesinde **OSM yaya ağında merdiven eksik olmadığı**, aksine kapı önündeki yolun (`osm=732302606`) `osm=1536478273` merdiveniyle ana tekerlekli sandalye bileşeninden (`main_wheelchair_component_id`) **zaten izole olduğu** görülmüştür. Aşağıdaki ön ölçümde RPC fonksiyonu hedefi `100 m` bağlanma sınırı içinde doğrudan `main_wheelchair_component_id` üzerine bağladığı için merdiven ötesindeki kaldırıma (`osm=1536478274`, kapıdan `16,3 m` uzakta) bağlanarak merdivensiz rota raporlamıştır. İzole hedef davranışı (`no_route` vs merdiven önüne kadar uyarı) ekip kararıyla netleştirilip test yeniden çalıştırılıncaya kadar **aşağıdaki "0 merdiven / %100" sonuçları teze alınmamalıdır.**

- **Kampüs:** `ktu-kanuni` (KTÜ Kanuni Kampüsü, 13 noktalı poligon + OSM yaya ağı)
- **1. Dönem Odak Binası:** Elektrik-Elektronik ve Bilgisayar Mühendisliği (`KTU-EEMBM`) — tüm senaryolar bu binaya giden (veya ters yönünü doğrulayan) rotalardan oluşur
- **Test rolü:** `anon` (`SECURITY DEFINER` RPC — mobil istemcinin gerçek çağrı yolu)
- **Ölçüm tekrarı:** Her senaryo ve profil için `3` çalıştırmanın ortanca (median) süresi
- **TS 9111 eğim üst sınırı:** `>= %8.1` geçilemez, merdivenler tamamen kapalı
- **Oluşturulma tarihi:** `2026-12-17 13:06 UTC`

---

## 1. Yönetici Özeti (Tez ve TÜBİTAK Metrikleri)

| Metrik | Değer |
|---|---|
| Toplam test senaryosu | **14** (başarılı: **14/14**) |
| Merdivensiz erişilebilir rota başarı oranı (`hareket_kisitli`) | **%100.0** (0 merdiven) |
| `standart` rotada merdiven içeren senaryo sayısı | **14 / 14** |
| Ortalama mesafe değişimi (tüm senaryolar, `hareket_kisitli` vs `standart`) | **+16.7%** (ortanca: **+17.0%**) |
| Uzayan rotalarda ortalama uzama oranı (merdiven baypas maliyeti) | **+22.3%** (en yüksek: **+46.2%**) |
| Ortalama rota hesaplama süresi (`hareket_kisitli`) | **12.0 ms** (en yüksek: **16.0 ms**) |
| Ortalama rota hesaplama süresi (`standart`) | **14.0 ms** |
| Uç durum / hata sözleşmesi kontrolleri | **3/3 PASS** |

> **Not:** Bazı bina çiftlerinde (ör. `KTU-OGR → KTU-KUT` veya `KTU-KUT → KTU-FRB`) `hareket_kisitli` rotası daha kısa görünebilir; bunun nedeni `standart` profilinin merdivenli ana girişten, `hareket_kisitli` profilinin ise yola daha yakın erişilebilir yan/rampa girişinden başlaması veya bitmesidir.

---

## 2. Senaryo Bazlı Kıyaslama Tablosu (`standart` vs `hareket_kisitli`)

| No | Senaryo | Standart (m) | Standart Merdiven | Erişilebilir (m) | Erişilebilir Merdiven | Mesafe Farkı | Uzama (%) | Adım | Süre (ms, std / erş) | Durum |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `S01` | Rektörlük → Bilgisayar Mühendisliği (Ana H1 Ölçütü) | 730.6 | 2 | 854.8 | 0 | +124.2 m | +17.0% | 9 | 14.0 / 12.3 | PASS |
| `S02` | Bilgisayar Mühendisliği → Rektörlük (Ters Yön) | 730.6 | 2 | 854.8 | 0 | +124.2 m | +17.0% | 9 | 14.3 / 12.4 | PASS |
| `S03` | Öğrenci İşleri → Bilgisayar Mühendisliği | 999.7 | 3 | 1190.9 | 0 | +191.2 m | +19.1% | 12 | 16.0 / 13.6 | PASS |
| `S04` | Merkez Kütüphane → Bilgisayar Mühendisliği | 746.8 | 3 | 792.0 | 0 | +45.2 m | +6.1% | 10 | 15.4 / 13.0 | PASS |
| `S05` | Farabi Hastanesi → Bilgisayar Mühendisliği | 1037.5 | 1 | 1015.4 | 0 | -22.1 m | -2.1% | 11 | 13.7 / 12.8 | PASS |
| `S06` | Fen Fakültesi → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 528.9 | 2 | 658.7 | 0 | +129.8 m | +24.5% | 9 | 21.6 / 16.0 | PASS |
| `S07` | Mimarlık Fakültesi → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 289.0 | 2 | 421.0 | 0 | +132.0 m | +45.7% | 9 | 13.0 / 11.8 | PASS |
| `S08` | Makina Fakültesi → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 314.6 | 2 | 460.0 | 0 | +145.4 m | +46.2% | 9 | 12.0 / 10.5 | PASS |
| `S09` | İnşaat Mühendisliği → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 420.7 | 3 | 570.8 | 0 | +150.1 m | +35.7% | 8 | 12.3 / 11.2 | PASS |
| `S10` | İktisadi ve İdari Bilimler Fakültesi → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 282.6 | 4 | 284.6 | 0 | +2.0 m | +0.7% | 6 | 11.1 / 9.6 | PASS |
| `S11` | Orman Fakültesi → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 313.6 | 1 | 291.6 | 0 | -22.0 m | -7.0% | 8 | 11.3 / 9.3 | PASS |
| `S12` | KTÜ Camii → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 674.5 | 2 | 816.6 | 0 | +142.1 m | +21.1% | 9 | 12.7 / 12.2 | PASS |
| `S13` | Atatürk Kültür Merkezi → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 1027.6 | 2 | 1154.0 | 0 | +126.4 m | +12.3% | 12 | 15.2 / 12.3 | PASS |
| `S14` | Tıp Fakültesi Dekanlığı → Bilgisayar Mühendisliği (Erişilebilir Giriş) | 806.4 | 1 | 784.3 | 0 | -22.1 m | -2.7% | 8 | 12.9 / 11.2 | PASS |

---

## 3. Uç Durum ve Hata Sözleşmesi Kontrolleri

| No | Kontrol | Sonuç | Ayrıntı |
|---|---|---|---|
| `E01` | Desteklenmeyen profil (gorme_engelli) | PASS | `SQLSTATE=22023, detail=route.error.invalid_profile` |
| `E02` | Kampüs dışı koordinat | PASS | `SQLSTATE=22023, detail=route.error.out_of_campus` |
| `E03` | Aynı başlangıç ve hedef (0 m varış — KTU-EEMBM) | PASS | `already_at_destination=True, distance_m=0.0` |

---

## 4. Yeniden Üretilebilirlik

Bu tablo elle yazılmamıştır; aşağıdaki komutla [test_scenarios_t68.json](../config/test_scenarios_t68.json) üzerinden otomatik üretilmiştir:

```bash
python routing/scripts/run_route_scenarios.py --report-out routing/docs/ROTA_TEST_RAPORU_T68.md
```
