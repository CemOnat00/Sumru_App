# Mobil mimari (Cem'in alanı)

Kapsam: yalnızca `mobile/`. Supabase şeması/RLS (Ali) ve rotalama/pgRouting (Burak) bu belgede yalnızca arayüz sözleşmesi olarak yer alır; içeriklerine karar verilmez. Kaynaklar: CLAUDE.md, Trello [Cem] kartları. Bilinmeyen kısım için tahmin yazılmaz, "KARAR BEKLİYOR" yazılır.

## 1. Genel bakış
Sumru: engelli bireyler (yürüme, görme, işitme, zihinsel) için erişilebilir kampüs navigasyonu. Kapsam yalnızca KTÜ kampüsü (9 Kasım kararı). Kampüs sınırı, koordinatlar ve eşikler koda gömülmez; ayar veya seed dosyasında durur.
1. dönem prototip akışları (2 Ocak 2027): girişsiz harita ve 4 tür nokta, nokta detayı, e-posta girişi, fotoğraflı nokta ekleme, hareket kısıtlı profil için dış rota + yazılı adım listesi, engel türü seçimi, i18n.

## 2. Sistem şeması
Mobil uygulama (Expo/React Native) -> Supabase (Auth, PostgREST/RPC, Storage; PostGIS + pgRouting) ; harita altlığı Google Maps (yalnızca altlık). Rota Google'dan alınmaz.

## 3. Teknoloji seçimleri
| Katman | Seçim | Neden |
|---|---|---|
| Mobil | Expo + React Native + TypeScript, Expo Router | Trello T-22; çapraz platform |
| Harita | react-native-maps + Google Maps, map ID yok, kendi sarmalayıcımız | CLAUDE.md; ileride MapLibre'ye geçiş kolay olsun |
| Konum | expo-location (yalnızca ön plan) | T-20 |
| Sesli okuma | expo-speech (2. dönem) | Proje durumu |
| i18n | i18next | T-22 |
| Lint/format | ESLint + Prettier (+ isteğe bağlı Husky) | T-22 |
| CI/CD | GitHub Actions (lint + typecheck + test her PR'da), EAS Build development profili | T-22; Cem kararı |
| Backend | Supabase (Ali) | CLAUDE.md |

## 4. Klasör yapısı ve katmanlar
Mevcut düzen (T-22 sonrası, katmanlar gerektikçe eklenir; Cem'in onayı bekleniyor, katmanları şimdi tanımlama seçeneği açık):
- `src/app/` Expo Router rotaları (`_layout.tsx` QueryClientProvider, `index.tsx` harita, `points.tsx` liste, `point/[id].tsx` nokta detayı)
- `src/lib/` Supabase istemcisi (`supabase.ts`, yalnızca girişsiz okuma, oturum saklamaz) ve TanStack Query istemcisi
- `src/components/map/` tek harita sarmalayıcı (`SumruMap`, kendi tipleri); `react-native-maps`'e yalnızca burası dokunur (ESLint `no-restricted-imports`)
- `src/config/` ayar dosyaları (`default-region.ts` KTÜ başlangıç bölgesi, ileride bölge verisinden; `campus.ts` kampüs sınır kutusu `CAMPUS_BBOX`, kaynağı seed/geojson poligonu + pay, liste ekranı sorgusu; `maps.ts`)
- `src/a11y/` ekran okuyucu yardımcıları (`focus.ts` odak verme, `announce.ts` gecikmeli iOS duyurusu); `src/navigation/useGuardedPush.ts` çift basma kilidi; `src/components/FocusPressable.tsx` basılı/odaklı stil
- `src/location/` ön plan konum izni hook'u
- `src/i18n/` i18next başlatma + `locales/tr.json`
- `src/points/` nokta tipleri (API sözleşmesi), `BboxPointRow`/`PointDetailRow`, RPC katmanı (`api.ts`), Postgres kod -> i18n hata eşlemesi, bbox, haversine, liste dönüştürücüsü, TanStack Query hook'ları; `sample-points.ts` yalnızca test fixture'ı
- `src/theme/tokens.ts` Figma tasarım token'ları; `src/components/icons/` Material Symbols SVG yolları (Apache-2.0)
- `src/__tests__/`, `src/test/setup.ts` testler ve kurulum
Sabit kural: harita çağrıları yalnızca harita sarmalayıcı bileşeninden geçer (harita hazır olunca `getMapBoundaries` ile gerçek görünür alan da sarmalayıcıda okunur ve `onRegionChange` ile iletilir).
Ekran düzeni kuralı (T-57): ana ekranda üst kartların okuma sırası başlık, "Listede gör", durum kartlarıdır; "Listede gör" haritanın alt çocuklarına konmaz (Android TalkBack geometrik sırası). Liste ekranı sırası bir kez belirlenir (konum ilk yanıtına kadar yükleniyor), sonra değişmez. TanStack Query yeniden denemesi yalnızca ağ hatasında, en çok 1 kez.

## 5. Veri modeli
Ali'nin ER diyagramı ve Supabase şeması (T-49) esastır; mobil taraf yalnızca sözleşmeyi tüketir. Nokta katmanı gerçek veriyle çalışır (T-57): `points_in_bbox` ve `get_point_detail` RPC'leri, giriş gerektirmez. Veritabanında nokta henüz yoksa boş durum mesajı gösterilir.

## 6. API sözleşmesi
Kaynak: `supabase/docs/api_contract.md` (Ali). Mobilde kullanılanlar: `points_in_bbox` (§1), `get_point_detail` (§2); hata kodu eşlemesi §5 (`src/points/errors.ts`). Burak'ın rota API ve adım metinleri sözleşmesi: KARAR BEKLİYOR. Sözleşmede olmayan uç nokta kullanılmaz.

## 7. Kimlik doğrulama ve yetkilendirme
E-posta + şifre (Supabase Auth); harita girişsiz açılır. Oturum belirteci expo-secure-store'da. KARAR BEKLİYOR: supabase-js için depolama bağdaştırıcısı ayrıntısı (SecureStore boyut sınırı) T-22'de netleşecek.

## 8. Güvenlik ilkeleri
- Girdi doğrulama sunucuda (RLS/DB) yapılır; istemci doğrulaması yalnızca kullanım kolaylığıdır.
- Hassas veri güvenli depolamada; log'a belirteç, e-posta, konum yazılmaz.
- Gizli anahtar repoya girmez; `EXPO_PUBLIC_` değişkenleri pakete gömülür, gizli değer taşımaz; service_role anahtarı istemcide yok.
- Google Maps API anahtarı paket adına/imzaya kısıtlı.
- Yeni bağımlılık eklenmeden önce gerekçe yazılır.
- Konum izni yalnızca ön planda; izin reddedilse de harita çalışır.

## 9. Kodlama standartları
- TypeScript strict; ESLint + Prettier temiz.
- Tüm kullanıcı metinleri i18n dosyasında; KTÜ'ye özgü değer yok.
- Erişilebilirlik: etiket/rol/ipucu, 44×44 pt, 4.5:1 kontrast, dinamik yazı; hiçbir bilgi yalnızca renk veya sesle verilmez.
- Kritik mantık testli. Bitti tanımı: PO'nun 2 Kasım User Story kartındaki liste.
- Commit: `T-<Trello kart no>: kısa açıklama`.

## 10. Kararlar günlüğü (ADR)
| Tarih | Karar | Gerekçe | Alternatifler | Karar veren |
|---|---|---|---|---|
| 2026-11-04 | Mobil Tech Lead dosyaları `mobile/` altında; kişisel kurallar `CLAUDE.local.md`'de | Ali ve Burak'ın dosyalarına bulaşmamak | Paylaşılan CLAUDE.md'yi düzenlemek | Cem |
| 2026-11-04 | CI/CD: GitHub Actions | T-22 ile uyumlu | Yok | Cem |
| 2026-11-04 | Görev kimliği = Trello kart numarası (T-22 vb.) | Trello ile bire bir izlenebilirlik | T-001 sıralı numara | Cem (öneriyi kabul etti) |
| 2026-11-04 | Test çatısı: jest-expo + @testing-library/react-native; paket yöneticisi: npm | Expo varsayılanı, RN bileşen testine uygun | pnpm; çatısız bırakmak | Cem |
| 2026-11-29 | T-22: Expo SDK 58, `app.config.ts`, uygulama kimliği `com.sumru.app` (varsayım; Cem itiraz etmedi), harita anahtarları react-native-maps eklentisine ortam değişkeninden verilir, `react-dom` override 19.3.0 | Expo/SDK uyumu; Google altlığı için anahtar bağlama | Eski `ios.config`/`android.config` (anahtarı bağlamıyordu) | Tech Lead, ajan bulgusuyla |
| 2026-11-29 | Harita sağlayıcısı yalnızca anahtar varken Google'a zorlanır; anahtarsız iOS Apple Maps'e düşebilir (yalnızca geliştirme) | Anahtarsız zorlamak native hata verir | Her zaman Google | Tech Lead, reviewer bulgusuyla |
| 2026-11-04 | GitHub kapsamı: kod + CLAUDE.md + mobile/ + .github/; Dokumanlar/ ve PO not defteri ignore | Kişisel/iç belgeler repoya girmez | Belgeler de girsin | Cem |
| 2026-12-09 | T-51: `react-native-svg` eklendi (Expo SDK uyumlu sürüm, `expo install`) | Figma'daki işaretçi şekilleri (üçgen, eşkenar dörtgen, kesikli kenar) ve Material Symbols ikonları SVG ister; `@expo/vector-icons` kullanılmaz (Cem kararı, 8 Aralık) | `@expo/vector-icons`; PNG ikon | Cem |
| 2026-12-09 | T-57: `@supabase/supabase-js` eklendi; istemci yalnızca girişsiz okuma için, `persistSession/autoRefreshToken/detectSessionInUrl: false`; secure-store bağdaştırıcısı giriş kartında (TD-13) | api_contract.md RPC'leri supabase-js ile çağrılır; oturum saklama gerekmeyen okumada belirteç yok | Ham `fetch` ile PostgREST | Cem |
| 2026-12-09 | T-57: `react-native-url-polyfill` eklendi (istemci dosyasında `import 'react-native-url-polyfill/auto'`) | supabase-js, RN'de eksik `URL` API'sini ister (Supabase RN belgesi) | Elle polyfill | Cem |
| 2026-12-09 | T-57: `@tanstack/react-query` eklendi | Bölgeye göre nokta sorgusu: önbellek, `keepPreviousData` ile bölge değişirken önceki noktalar kalır, yükleniyor/hata durumları, yeniden deneme | `useEffect` + elle durum | Cem |

## 11. Açık sorular
Kapandı (2026-11-04, Cem): test çatısı jest-expo + @testing-library/react-native; paket yöneticisi npm; GitHub'a kod, mobile/, .github/ ve CLAUDE.md girer, Dokumanlar/ ve PO not defteri girmez; T-20 ve T-22 henüz yapılmadı.
- KARAR BEKLİYOR: Burak'ın klasör adı (README'de "netleşecek" yazıyor).
- KARAR BEKLİYOR: repo herkese açık (PUBLIC); açık kalacak mı, özel mi olacak?
