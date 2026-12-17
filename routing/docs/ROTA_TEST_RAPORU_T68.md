# Sumru Rota Test Raporu (`T-68` — 14 Senaryo Kıyaslama ve Performans Ölçümü)

- **Kampüs:** `ktu-kanuni` (KTÜ Kanuni Kampüsü, 13 noktalı poligon + 5 odak bina + OSM yaya ağı)
- **Test rolü:** `anon` (`SECURITY DEFINER` RPC — mobil istemcinin gerçek çağrı yolu)
- **Ölçüm tekrarı:** Her senaryo ve profil için `3` çalıştırmanın ortanca (median) süresi
- **TS 9111 eğim üst sınırı:** `>= %8.1` geçilemez, merdivenler tamamen kapalı
- **Oluşturulma tarihi:** `2026-12-17 09:41 UTC`

---

## 1. Yönetici Özeti (Tez ve TÜBİTAK Metrikleri)

| Metrik | Değer |
|---|---|
| Toplam test senaryosu | **14** (başarılı: **14/14**) |
| Merdivensiz erişilebilir rota başarı oranı (`hareket_kisitli`) | **%100.0** (0 merdiven) |
| `standart` rotada merdiven içeren senaryo sayısı | **12 / 14** |
| Ortalama mesafe değişimi (tüm senaryolar, `hareket_kisitli` vs `standart`) | **+3.2%** (ortanca: **+3.6%**) |
| Uzayan rotalarda ortalama uzama oranı (merdiven baypas maliyeti) | **+13.5%** (en yüksek: **+22.4%**) |
| Ortalama rota hesaplama süresi (`hareket_kisitli`) | **11.7 ms** (en yüksek: **13.1 ms**) |
| Ortalama rota hesaplama süresi (`standart`) | **13.0 ms** |
| Uç durum / hata sözleşmesi kontrolleri | **3/3 PASS** |

> **Not:** Bazı bina çiftlerinde (ör. `KTU-OGR → KTU-KUT` veya `KTU-KUT → KTU-FRB`) `hareket_kisitli` rotası daha kısa görünebilir; bunun nedeni `standart` profilinin merdivenli ana girişten, `hareket_kisitli` profilinin ise yola daha yakın erişilebilir yan/rampa girişinden başlaması veya bitmesidir.

---

## 2. Senaryo Bazlı Kıyaslama Tablosu (`standart` vs `hareket_kisitli`)

| No | Senaryo | Standart (m) | Standart Merdiven | Erişilebilir (m) | Erişilebilir Merdiven | Mesafe Farkı | Uzama (%) | Adım | Süre (ms, std / erş) | Durum |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `S01` | Rektörlük → EEM/BM (Ana H1 Ölçütü) | 730.6 | 2 | 854.8 | 0 | +124.2 m | +17.0% | 9 | 14.1 / 12.8 | PASS |
| `S02` | EEM/BM → Rektörlük (Ters Yön) | 730.6 | 2 | 854.8 | 0 | +124.2 m | +17.0% | 9 | 14.4 / 12.5 | PASS |
| `S03` | Öğrenci İşleri → Merkez Kütüphane | 535.9 | 2 | 483.4 | 0 | -52.5 m | -9.8% | 6 | 12.7 / 10.9 | PASS |
| `S04` | Merkez Kütüphane → Farabi Hastanesi | 932.0 | 1 | 868.2 | 0 | -63.8 m | -6.8% | 15 | 12.9 / 12.4 | PASS |
| `S05` | Öğrenci İşleri → EEM/BM | 999.7 | 3 | 1190.9 | 0 | +191.2 m | +19.1% | 12 | 15.6 / 12.9 | PASS |
| `S06` | Rektörlük → Merkez Kütüphane | 259.5 | 1 | 145.3 | 0 | -114.2 m | -44.0% | 3 | 10.8 / 8.8 | PASS |
| `S07` | Rektörlük → Farabi Hastanesi | 791.1 | 3 | 892.8 | 0 | +101.7 m | +12.9% | 17 | 13.1 / 12.6 | PASS |
| `S08` | EEM/BM → Merkez Kütüphane | 746.8 | 3 | 792.0 | 0 | +45.2 m | +6.1% | 10 | 14.8 / 11.9 | PASS |
| `S09` | EEM/BM → Farabi Hastanesi | 1037.5 | 1 | 1015.4 | 0 | -22.1 m | -2.1% | 11 | 13.8 / 12.5 | PASS |
| `S10` | Öğrenci İşleri → Farabi Hastanesi | 894.0 | 1 | 1005.4 | 0 | +111.4 m | +12.5% | 13 | 13.2 / 12.5 | PASS |
| `S11` | Öğrenci İşleri → Rektörlük | 276.4 | 1 | 338.2 | 0 | +61.8 m | +22.4% | 5 | 10.3 / 9.7 | PASS |
| `S12` | Fen Fakültesi → Mimarlık (Koordinat RPC) | 240.0 | 0 | 240.0 | 0 | +0.0 m | +0.0% | 4 | 10.4 / 10.0 | PASS |
| `S13` | KTÜ Camii → Makina Fakültesi (Koordinat RPC) | 468.6 | 0 | 468.6 | 0 | +0.0 m | +0.0% | 8 | 11.5 / 10.7 | PASS |
| `S14` | Atatürk Kültür Merkezi → İİBF (Koordinat RPC) | 1132.2 | 1 | 1144.2 | 0 | +12.0 m | +1.1% | 17 | 14.7 / 13.1 | PASS |

---

## 3. Uç Durum ve Hata Sözleşmesi Kontrolleri

| No | Kontrol | Sonuç | Ayrıntı |
|---|---|---|---|
| `E01` | Desteklenmeyen profil (gorme_engelli) | PASS | `SQLSTATE=22023, detail=route.error.invalid_profile` |
| `E02` | Kampüs dışı koordinat | PASS | `SQLSTATE=22023, detail=route.error.out_of_campus` |
| `E03` | Aynı başlangıç ve hedef (0 m varış) | PASS | `already_at_destination=True, distance_m=0.0` |

---

## 4. Yeniden Üretilebilirlik

Bu tablo elle yazılmamıştır; aşağıdaki komutla [test_scenarios_t68.json](../config/test_scenarios_t68.json) üzerinden otomatik üretilmiştir:

```bash
python routing/scripts/run_route_scenarios.py --report-out routing/docs/ROTA_TEST_RAPORU_T68.md
```
