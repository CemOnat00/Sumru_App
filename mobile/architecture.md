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
- `src/app/` Expo Router rotaları (`_layout.tsx` QueryClientProvider + AuthProvider, `index.tsx` harita, `points.tsx` liste, `point/[id].tsx` nokta detayı, `auth/sign-in.tsx`, `auth/sign-up.tsx`, `auth/forgot-password.tsx` D1–D4 hesap ekranları, `auth/reset-password.tsx` e-posta bağlantısıyla yeni şifre, `location-permission.tsx` F3 konum izni ön ekranı, `add-point.tsx` E0–E6 nokta ekleme akışı orkestratörü; adımlar `src/components/add-point/`: `LocationStep`, `TypeStep`, `DetailsStep`, `SuccessView`, `AuthRequiredView`, `DraftPrompt`)
- `src/lib/` Supabase istemcisi (`supabase.ts`, `expo-secure-store` parçalı depolama bağdaştırıcısı `secure-storage.ts` ile kalıcı oturum) ve TanStack Query istemcisi
- `src/auth/` oturum sağlayıcısı (`AuthContext.tsx`), istemci doğrulama (`validation.ts`), Supabase Auth hata eşlemesi (`errors.ts`), şifre sıfırlama derin bağlantısı (`recovery-link.ts`) ve giriş -> şifremi unuttum e-posta aktarımı (`email-handoff.ts`, URL'ye konmaz)
- `src/components/StatusBanner.tsx` ortak durum şeridi (warning/error/info/success, isteğe bağlı eylem düğmesi; kapsayıcı canlı bölge hep bağlı, hata `alert`); `src/components/auth/` hesap ekranlarının ortak parçaları (`AuthFormLayout` iskeleti: büyük yazı ölçeğinde alt düğmeler içerikle kayar, `AuthTextField`, `AuthHeader`, `PrimaryButton`)
- `src/components/map/` tek harita sarmalayıcı (`SumruMap`, kendi tipleri; `routeLine` prop'u rota çizgisi + başlangıç/bitiş işaretçisi çizer ve haritayı sığdırır: yalnızca çizgi değişince ve görünür alan okunduktan sonra; sığdırma sonrası bölge durumu olaylarla güncellenir; çizgi kenarlığı zIndex 1, çizgi 2); `react-native-maps`'e yalnızca burası dokunur (ESLint `no-restricted-imports`)
- `src/config/` ayar dosyaları (`default-region.ts` KTÜ başlangıç bölgesi, ileride bölge verisinden; `campus.ts` kampüs sınır kutusu `CAMPUS_BBOX`, kaynağı seed/geojson poligonu + pay, liste ekranı sorgusu; `maps.ts`)
- `src/a11y/` ekran okuyucu yardımcıları (`focus.ts` odak verme, `announce.ts` gecikmeli iOS duyurusu); `src/navigation/useGuardedPush.ts` çift basma kilidi; `src/components/FocusPressable.tsx` basılı/odaklı stil
- `src/app/route/` rota ekranları (T-65): `destination.tsx` (C1 hedef arama), `start.tsx` (C2/C3 başlangıç), `result.tsx` (C4/C5/C7 harita + özet), `steps.tsx` (C6 yazılı adımlar). Seçim expo-router parametreleriyle taşınır (`src/route/params.ts`; sayı `^-?\d+(\.\d+)?$`, ad en çok 120 karakter); `app/route/_layout.tsx` rota yığınını kurar ve çıkışta paylaşılan konumu siler. "Bulunduğum yer" konumu rota akışında bir kez okunur ve bellekte paylaşılır (`src/route/here-position.ts`; URL'ye girmez, 5 ondalığa yuvarlanır, başlangıç gönderilince silinir); sorgu anahtarı da yuvarlanmış koordinat kullanır, adım ekranı sonuç ekranının önbelleğindeki rotayı kullanır. Çıkışlar `useRouteExits` (`src/route/navigation.ts`): geri gidilebiliyorsa `dismissTo`, değilse `replace` (yığın büyümez). Kalıcı hatalarda (`isPermanentRouteError`) "Tekrar dene" yoktur, başlangıç/hedef değiştirme vardır. Sonuç ekranı: özet metni haritadan önce okunur (ağaçta önce, `column-reverse`); `fontScale > 1,5` iken ekran tek `ScrollView`, harita küçük kutuda, alt kart varsayılan açık; aksi halde kart kapalı açılır (Genişlet/Daralt, `accessibilityState.expanded`). Yükleniyor ve özet tek `LiveStatus` Text'inde (Android canlı bölge, iOS gecikmeli duyuru); seçilen profil rotaya gitmiyorsa `RouteProfileLine` uyarı şeridi gösterir; girişler: ana ekranda "Nereye?" ve nokta detayında "Buraya rota". `src/components/route/` ortak parçalar (profil satırı, radyo kart, adım satırı, fixture şeridi)
- `src/route/` rota veri katmanı: `api.ts` (RPC / fixture), `types.ts`, `errors.ts`, `names.ts` (istemci adlarını yanıta işler), `delay.ts` (fixture gecikmesi), `step-text.ts`, `places.ts`, `hooks.ts`, `fixtures/*.json`
- `src/location/` ön plan konum izni hook'u
- `src/profile/` rota profili (T-103): `types.ts` (profil kodları, `isActiveProfile`, `routeProfileFor`), `storage.ts` (AsyncStorage), `ProfileProvider` + `useProfile()` (`profile`, `routeProfile`, `setProfile`, `ready`, `profileAsked`, `markProfileAsked`); `src/components/profile/ProfileOptionList` F1 ve F2'de ortak; `src/auth/useOpenSignIn.ts` tüm "Giriş yap" eylemlerini `/auth/sign-in`'e götürür (`useGuardedPush`); Ali'nin giriş ekranı başarılı girişte `router.back()` yapar. Profil Hesap satırı `useAuth()` ile giriş yok / var (e-posta + "Hesabım") / yükleniyor durumlarını gösterir. İlk açılışta `index.tsx` profil sorulmadıysa `/onboarding/profile`'a yönlendirir (saklama okunana kadar tam ekran yükleniyor görünümü); derin bağlantıyla doğrudan başka ekrana açılan kullanıcı F2'yi atlar (kabul edildi)
- `src/i18n/` i18next başlatma + `locales/tr.json`
- `src/points/` nokta tipleri (API sözleşmesi), `BboxPointRow`/`PointDetailRow`/`NearbyPointRow`/`CreatePointInput`, okuma RPC katmanı (`api.ts`), ekleme/fotoğraf RPC katmanı (`create-api.ts`: `check_nearby_points`, `create_accessibility_point`, `point-photos`, `attach_point_photo`; kısmi hata `PartialSubmitError`), gönderim kancası `useSubmitPoint.ts`, fotoğraf küçültme `photo-processing.ts`, kullanıcıya bağlı taslak `draft-storage.ts`, çevrimdışı taslak depolama (`draft-storage.ts`), Postgres kod+detay -> i18n hata eşlemesi, bbox, haversine, liste dönüştürücüsü, TanStack Query hook'ları; `sample-points.ts` yalnızca test fixture'ı
- `src/theme/tokens.ts` Figma tasarım token'ları; `src/components/icons/` Material Symbols SVG yolları (Apache-2.0)
- `src/__tests__/`, `src/test/setup.ts` testler ve kurulum
Veri kaynağı (T-58): `src/config/data-source.ts`; `EXPO_PUBLIC_DATA_SOURCE=live` dışında (varsayılan) `src/points/fixtures/` örnek verisi döner ve ekranda "Örnek veri" şeridi çıkar. Haritada göster: detay ekranı `/` rotasına `focusLat/focusLng/focusId/focusTick` parametresi verir, ana ekran `animateTo` yapar.
Sabit kural: harita çağrıları yalnızca harita sarmalayıcı bileşeninden geçer (harita hazır olunca `getMapBoundaries` ile gerçek görünür alan da sarmalayıcıda okunur ve `onRegionChange` ile iletilir).
Ekran düzeni kuralı (T-57, T-65'te güncellendi): ana ekranda üst kartların okuma sırası başlık, hata/bildirim kartları, sonra düğmelerdir ("Nereye?", "Listede gör"...); `fontScale > 1,5` iken üst alan oranı 0,4'ten 0,6'ya çıkar; "Listede gör" haritanın alt çocuklarına konmaz (Android TalkBack geometrik sırası). Liste ekranı sırası bir kez belirlenir (konum ilk yanıtına kadar yükleniyor), sonra değişmez. TanStack Query yeniden denemesi yalnızca ağ hatasında, en çok 1 kez.

## 5. Veri modeli
Ali'nin ER diyagramı ve Supabase şeması (T-49) esastır; mobil taraf yalnızca sözleşmeyi tüketir. Nokta katmanı gerçek veriyle çalışır (T-57): `points_in_bbox` ve `get_point_detail` RPC'leri, giriş gerektirmez. Veritabanında nokta henüz yoksa boş durum mesajı gösterilir.

## 6. API sözleşmesi
Kaynak: `supabase/docs/api_contract.md` (Ali). Mobilde kullanılanlar: `points_in_bbox` (§1), `get_point_detail` (§2), `point-photos` Storage (§3), `check_nearby_points` (§3.1), `create_accessibility_point` (§3.2), `attach_point_photo` (§3.3) (T-63; `feat/T-56-point-creation-backend` dahil); hata kodu eşlemesi §5 (`src/points/errors.ts`). Rota (T-65, Burak): kaynak `supabase/migrations/20261207135144_routing_rpc_calculate_route.sql`; `calculate_route` (koordinat) ve `calculate_route_between_buildings` (bina kodu), `src/route/api.ts`. Adım cümlesi `instruction_key` + `instruction_params` ve `route.*` i18n anahtarlarından kurulur (`src/route/step-text.ts`); Türkçe `instruction` alanı ekranda kullanılmaz (9 Aralık kararı). Hatalar `DETAIL = route.error.*` -> aynı i18n anahtarı; ağ hatası `errors.network` (yeniden deneme kuralı değişmez). Koordinat RPC'si ad almaz: adlar istemcide taşınır (`src/route/names.ts`); ad yoksa i18n yedeği ("Başlangıç noktası", "Hedef noktası"); sunucunun `already_at_destination` için gönderdiği "Hedef noktası" metni ad sayılmaz. Yer listeleri `public.buildings`, `building_entrances`, `pois` PostgREST okumasıdır (§4). Veri kaynağı tek anahtar: `EXPO_PUBLIC_DATA_SOURCE` = `fixture` (varsayılan) | `live` (`src/config/data-source.ts`). Fixture hata yolları (demo ve test): başlangıç ya da hedef `CAMPUS_BBOX` dışındaysa `route.error.out_of_campus`; koordinatlardan biri `src/route/fixtures/route-errors.json` `noRoute` listesindeki noktaysa (1 m içinde) ve profil listedeyse `route.error.no_route` (C7); varsayılan olarak başlangıç listesindeki "Farabi Hastanesi Acil Giriş" ile hareket kısıtlı profilde tetiklenir; Burak'ın son RPC'si canlıya uygulanana ve Cem onaylayana kadar fixture (`src/route/fixtures/*.json`, 600 ms gecikmeli). Sözleşmede olmayan uç nokta kullanılmaz.

## 7. Kimlik doğrulama ve yetkilendirme
E-posta + şifre (Supabase Auth); harita ve nokta okuma girişsiz açılır. Oturum belirteci `expo-secure-store` üzerinde parçalı bağdaştırıcı (`src/lib/secure-storage.ts`, parça sınırı 1800 UTF-8 bayt) ile saklanır; `persistSession: true`, `autoRefreshToken: true`, `detectSessionInUrl: false` (T-54, TD-13 kapandı). Yeni kullanıcı kaydında `profiles` kaydı veritabanı tetikleyicisi (`on_auth_user_created`) ile otomatik açılır. Belirteç, şifre ve e-posta asla loglanmaz.
Belirteç yenileme `AuthProvider`'da `AppState` ile yalnızca ön planda çalışır (`startAutoRefresh`/`stopAutoRefresh`). Çıkış sunucuya ulaşamazsa yerel oturum (`scope: 'local'`) kapatılır.
Şifre sıfırlama (T-54 inceleme): `resetPasswordForEmail(..., { redirectTo: Linking.createURL('auth/reset-password') })`; e-postadaki bağlantı uygulamayı `auth/reset-password` rotasında açar, `AuthProvider` bağlantıyı `expo-linking` ile okur ve ekran `updateUser({ password })` ile yeni şifreyi kaydeder. **Güvenlik (PR #27):** istemci `flowType: 'pkce'`; bağlantıdan yalnızca `?code` (+ varsa `sb_flow_id`) kabul edilir ve `exchangeCodeForSession` ile, yalnızca isteği yapan cihazda saklanan code_verifier sayesinde oturuma çevrilir. URL'deki `access_token/refresh_token` asla `setSession`'a gitmez (başka bir uygulama/sayfa kullanıcının oturumunu kendi hesabıyla değiştiremesin). Adres `passwordResetRedirectUrl()` ile birebir karşılaştırılır (scheme + host + yol; `exp://` yalnızca `__DEV__`), `type` varsa `recovery` olmalı, değişimden dönen `redirectType` `recovery` değilse oturum yerelde kapatılır; cihazda oturum açıkken gelen bağlantı işlenmez (`signedIn` durumu: önce çıkış, sonra yeni bağlantı; çıkış bekleyen PKCE doğrulayıcılarını da siler). Sonuç: bağlantı isteğin yapıldığı telefonda açılmalıdır. **Gerekli panel ayarı:** Supabase -> Authentication -> URL Configuration -> Redirect URLs listesine `sumru://auth/reset-password` (ve geliştirmede Expo Go için `exp://**`) eklenmeli; eklenmezse bağlantı Site URL'ye gider. Bağlantı URL'si loglanmaz.
Kayıtta e-posta doğrulaması açıkken kayıtlı adres hata dönmez (`identities: []`); hesabın varlığını açık etmemek için ekran iki durumu da kapsayan nötr bir metin gösterir.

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
| 2026-12-17 | T-54: `expo-secure-store` eklendi ve 1800 bayt UTF-8 parçalı depolama bağdaştırıcısı (`src/lib/secure-storage.ts`) ile `supabase-js` kalıcı oturumu açıldı | SecureStore 2048 bayt sınırını aşan JWT oturum JSON'unu güvenli saklamak ve TD-13'ü kapatmak | AsyncStorage (şifresiz); tek anahtar SecureStore (2048B taşma riski) | Ali (Cem PR onayı bekler) |
| 2026-12-17 | T-54 inceleme: şifre sıfırlama uygulama içinde tamamlanır (`sumru://auth/reset-password` derin bağlantısı + yeni şifre ekranı); ortak `StatusBanner` (`src/components/StatusBanner.tsx`) | Web sürümü yok, e-postadaki bağlantı başka yere götüremez; T-104 ve diğer ekranlar tek şerit bileşeni kullanır | Dönem 2'ye bırakmak; her ekranda ayrı şerit | Ali (Cem inceleme isteği) |
| 2026-12-17 | T-103: `@react-native-async-storage/async-storage` eklendi (yerel modül: dev client yeniden derlenmeli) | Engel türü hassas veridir ama yalnızca cihazda durur; hesaba bağlı değil, sunucuya gönderilmez (rotaya yalnızca hareket_kisitli/standart kodu gider). Gerekçe: basit kalıcılık, şifreleme anahtarına gerek yok, yedekleme davranışı. Anahtarlar sürümlü (`sumru.profile.v1`, `sumru.onboarding.profileAsked.v1`). Cihaz yedeğine (iCloud, Android auto-backup) girmesi açık karar: Cem kararı bekliyor | expo-secure-store; yalnızca bellek | Cem |
| 2026-12-17 | T-65: adım metni `instruction_key` + `instruction_params` + tr.json ile kurulur (`instruction` gösterilmez); veri kaynağı anahtarı `EXPO_PUBLIC_DATA_SOURCE` (`fixture` varsayılan, `live` Cem kararıyla); rota hataları `route.error.*` -> i18n | Karar tarihi 9 Aralık (Cem). Burak'ın RPC'si canlıya uygulanmadı; i18n ve test edilebilirlik. Release/EAS profillerinde `EXPO_PUBLIC_DATA_SOURCE` açıkça ayarlanmalı (devops, `eas.json`) | Türkçe `instruction`'ı göstermek; canlıya doğrudan bağlanmak | Cem (9 Aralık), Tech Lead |
| 2026-12-17 | T-104: `@react-native-async-storage/async-storage` (2.2.0) eklendi | F3 konum ön ekranı görüldü bayrağı (T-63 taslak saklaması da kullanır; T-103 ile uyumlu sürüm) | Bellek içi geçici durum | Cem |
| 2026-12-17 | T-63: `expo-image-picker` (~58.0.10) eklendi | Nokta ekleme: kamera/galeri fotoğraf seçimi (Trello T-63); izin metinleri `tr.json`'dan | Ham native kamera modülü | Tech Lead (Cem onayı bekliyor) |
| 2026-12-17 | T-63: `expo-image-manipulator` (~58.0.16) eklendi | api_contract.md §3 önerisi: yükleme öncesi uzun kenar en fazla 1600 px, JPEG 0.8; sunucu üst sınırı 5 MB. Boyut (5 MB) ve MIME (jpeg/png/webp) yüklemeden önce de denetlenir | Küçültmeden yüklemek (5 MB'ı aşabilir, mobil veri) | Tech Lead (Cem onayı bekliyor) |

## 11. Açık sorular
Kapandı (2026-11-04, Cem): test çatısı jest-expo + @testing-library/react-native; paket yöneticisi npm; GitHub'a kod, mobile/, .github/ ve CLAUDE.md girer, Dokumanlar/ ve PO not defteri girmez; T-20 ve T-22 henüz yapılmadı.
- KARAR BEKLİYOR: Burak'ın klasör adı (README'de "netleşecek" yazıyor).
- KARAR BEKLİYOR: repo herkese açık (PUBLIC); açık kalacak mı, özel mi olacak?
