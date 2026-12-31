import type { ExpoConfig } from 'expo/config';

import tr from './src/i18n/locales/tr.json';

// Harita anahtarları ortam değişkeninden okunur; yoksa derleme kırılmaz (Google sağlayıcısı kapalı kalır).
// Bunlar Google Maps istemci anahtarlarıdır ve uygulamaya gömülür: react-native-maps eklentisinin props'u olarak
// genel yapılandırma çıktısında (plugins) ve native dosyalarda (Android manifest, iOS Info.plist/AppDelegate) yer alır.
// Asıl koruma anahtarın Google Cloud'da kısıtlanmasıdır (Android: paket adı + SHA-1, iOS: bundle ID,
// her ikisi yalnızca ilgili Maps SDK API'siyle). Anahtar repoya veya gizli kanallara konmaz, ancak pakette görünür.
const googleMapsApiKeyIos = process.env.GOOGLE_MAPS_API_KEY_IOS ?? '';
const googleMapsApiKeyAndroid = process.env.GOOGLE_MAPS_API_KEY_ANDROID ?? '';

const config: ExpoConfig = {
  name: 'Sumru',
  slug: 'sumru',
  owner: 'cemonats-team',
  version: '1.0.0',
  scheme: 'sumru',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  // Uygulamanın koyu teması yok: koyu temalı telefonda açılış, klavye ve sistem pencereleri açık kalsın.
  userInterfaceStyle: 'light',
  platforms: ['ios', 'android'],
  ios: {
    bundleIdentifier: 'com.sumru.app',
  },
  android: {
    package: 'com.sumru.app',
    adaptiveIcon: {
      // Simge zemini: tasarım token'ı bg.inverse ile aynı (src/theme/tokens.ts).
      backgroundColor: '#121A2B',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
  },
  plugins: [
    'expo-router',
    'expo-localization',
    // Açılış ekranı: beyaz zemin, ortada kuş. Ölçüler src/components/splash/bird.ts ile aynı olmalı.
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: '#FFFFFF',
      },
    ],
    'expo-secure-store',
    // Android sürüm derlemesinde R8, WorkDatabase_Impl kurucusunu siliyor ve uygulama açılışta çöküyor
    // (react-native-maps -> androidx.work 2.9.1 -> Room 2.5.0; Room'un kendi kuralı kurucuyu saklamıyor).
    // R8 açık kalır, yalnızca kurucu saklanır.
    [
      'expo-build-properties',
      {
        android: {
          extraProguardRules: '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
        },
      },
    ],
    // Anahtarlar yalnızca bu eklentiye verilir (iOS: GMSServices + Google pod, Android: manifest meta-data);
    // bu nedenle eklenti props'u olarak yapılandırma çıktısında ve native dosyalarda görünür (bkz. dosya başı notu).
    // Map ID kullanılmaz.
    [
      'react-native-maps',
      {
        iosGoogleMapsApiKey: googleMapsApiKeyIos,
        androidGoogleMapsApiKey: googleMapsApiKeyAndroid,
      },
    ],
    // Yalnızca ön plan konumu; arka plan, "her zaman" izni ve hareket algılama kapalı.
    // İzin metni çeviri dosyasından (tr.json) okunur (TD-9).
    [
      'expo-location',
      {
        locationWhenInUsePermission: tr.permissions.locationWhenInUse,
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        motionUsagePermission: false,
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: false,
      },
    ],
    // Nokta ekleme fotoğraf seçimi (T-63); mikrofon izni kapalı.
    [
      'expo-image-picker',
      {
        cameraPermission: tr.permissions.camera,
        photosPermission: tr.permissions.photos,
        microphonePermission: false,
      },
    ],
  ],
  extra: {
    // `extra` içine yalnızca "anahtar var mı" bayrağı (boolean) yazılır; anahtarın kendisi buraya konmaz.
    // Anahtar yine de plugins props'unda ve native dosyalarda bulunur.
    googleMapsConfigured: {
      ios: googleMapsApiKeyIos !== '',
      android: googleMapsApiKeyAndroid !== '',
    },
    // EAS proje kimliği; gizli değil.
    eas: { projectId: '8e7cc0ab-1415-41e6-97e4-d6132dd306d6' },
  },
  experiments: {
    typedRoutes: true,
  },
};

export default config;
