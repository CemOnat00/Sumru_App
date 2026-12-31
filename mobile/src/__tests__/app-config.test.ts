import type { ExpoConfig } from 'expo/config';

import { STAGE } from '@/components/splash/bird';
import tr from '@/i18n/locales/tr.json';
import { colors } from '@/theme/tokens';

type PluginEntry = string | [string, Record<string, unknown>];

function loadConfig(env: Record<string, string | undefined>): ExpoConfig {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  for (const key of Object.keys(env)) if (env[key] === undefined) delete process.env[key];
  try {
    let loaded: ExpoConfig | undefined;
    jest.isolateModules(() => {
      loaded = jest.requireActual('../../app.config').default;
    });
    if (!loaded) throw new Error('app.config yüklenemedi');
    return loaded;
  } finally {
    process.env = saved;
  }
}

function pluginOptions(config: ExpoConfig, name: string): Record<string, unknown> {
  const entry = (config.plugins as PluginEntry[]).find((p) => Array.isArray(p) && p[0] === name);
  if (!entry || typeof entry === 'string') throw new Error(`${name} eklentisi seçeneksiz`);
  return entry[1];
}

describe('app.config', () => {
  it('react-native-maps eklentisine anahtarları ortam değişkenlerinden verir, map ID yok', () => {
    const config = loadConfig({
      GOOGLE_MAPS_API_KEY_IOS: 'ios-test',
      GOOGLE_MAPS_API_KEY_ANDROID: 'android-test',
    });
    const options = pluginOptions(config, 'react-native-maps');

    expect(options).toEqual({
      iosGoogleMapsApiKey: 'ios-test',
      androidGoogleMapsApiKey: 'android-test',
    });
    // Sınanan: anahtar `extra` alanına girmez, orada yalnızca boolean bayrak vardır.
    // Sınanmayan: anahtarın pakete girmediği iddiası yok; anahtar plugins props'unda (yukarıda) bulunur
    // ve native dosyalara yazılır. Koruma Google Cloud kısıtlamalarıdır.
    expect(config.extra?.googleMapsConfigured).toEqual({ ios: true, android: true });
    expect(JSON.stringify(config.extra)).not.toContain('test');
  });

  it("anahtarlar react-native-maps eklentisi props'unda bulunur (pakete gömülür, extra'da yok)", () => {
    const config = loadConfig({
      GOOGLE_MAPS_API_KEY_IOS: 'ios-test',
      GOOGLE_MAPS_API_KEY_ANDROID: 'android-test',
    });

    expect(JSON.stringify(config.plugins)).toContain('ios-test');
    expect(JSON.stringify(config.plugins)).toContain('android-test');
    expect(JSON.stringify(config.extra)).not.toContain('ios-test');
    expect(JSON.stringify(config.extra)).not.toContain('android-test');
  });

  it('koyu tema yok: arayüz stili açık', () => {
    expect(loadConfig({}).userInterfaceStyle).toBe('light');
  });

  it('expo-secure-store eklentisi kayıtlıdır', () => {
    const config = loadConfig({});
    expect(config.plugins).toContain('expo-secure-store');
  });

  it('Android sürüm derlemesinde Room kurucusu saklanır ve R8 kapatılmaz', () => {
    const { android } = pluginOptions(loadConfig({}), 'expo-build-properties') as {
      android: Record<string, unknown>;
    };

    expect(android.extraProguardRules).toContain(
      '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
    );
    expect(android.enableMinifyInReleaseBuilds).not.toBe(false);
    expect(android.enableProguardInReleaseBuilds).not.toBe(false);
  });

  it('konum eklentisinde arka plan ve her zaman izinleri kapalıdır ve izin metni tr.json kaynaklıdır', () => {
    const options = pluginOptions(loadConfig({}), 'expo-location');

    expect(options).toMatchObject({
      locationWhenInUsePermission: tr.permissions.locationWhenInUse,
      locationAlwaysAndWhenInUsePermission: false,
      locationAlwaysPermission: false,
      motionUsagePermission: false,
      isIosBackgroundLocationEnabled: false,
      isAndroidBackgroundLocationEnabled: false,
      isAndroidForegroundServiceEnabled: false,
    });

    const pickerOptions = pluginOptions(loadConfig({}), 'expo-image-picker');
    expect(pickerOptions).toMatchObject({
      cameraPermission: tr.permissions.camera,
      photosPermission: tr.permissions.photos,
      microphonePermission: false,
    });
  });

  it('anahtar boşken bayraklar false olur ve harita eklentisi hatasız çalışır', () => {
    const config = loadConfig({
      GOOGLE_MAPS_API_KEY_IOS: undefined,
      GOOGLE_MAPS_API_KEY_ANDROID: undefined,
    });
    const options = pluginOptions(config, 'react-native-maps');

    expect(config.extra?.googleMapsConfigured).toEqual({ ios: false, android: false });
    expect(options).toEqual({ iosGoogleMapsApiKey: '', androidGoogleMapsApiKey: '' });
    // Gerçek eklenti, boş anahtarla kayıt aşamasında hata vermez.
    const withMaps = jest.requireActual('react-native-maps/app.plugin').default;
    expect(() => withMaps({ name: 'Sumru', slug: 'sumru' }, options)).not.toThrow();
  });
});

// Projede @types/node yok; yalnızca gereken yüzey tiplenir. Yollar mobile/ köküne göredir (jest oradan çalışır).
type PngFile = { readUInt32BE(offset: number): number; readUInt8(offset: number): number };
const { readFileSync } = jest.requireActual<{ readFileSync(path: string): PngFile }>('fs');

// PNG başlığı (IHDR): genişlik, yükseklik ve renk türü (2 = RGB, 6 = RGBA).
function pngHeader(path: string) {
  const file = readFileSync(path);
  return {
    width: file.readUInt32BE(16),
    height: file.readUInt32BE(20),
    hasAlpha: file.readUInt8(25) === 6,
  };
}

describe('uygulama simgesi', () => {
  const config = loadConfig({});
  const adaptive = config.android?.adaptiveIcon;

  it('iOS simgesi 1024×1024 ve saydamlıksızdır (App Store saydam simgeyi reddeder)', () => {
    expect(pngHeader(config.icon as string)).toEqual({
      width: 1024,
      height: 1024,
      hasAlpha: false,
    });
  });

  it('Android katmanları 1024×1024; sembol katmanları saydam, zemin dolu', () => {
    const size = { width: 1024, height: 1024 };
    expect(pngHeader(adaptive?.foregroundImage as string)).toEqual({ ...size, hasAlpha: true });
    expect(pngHeader(adaptive?.monochromeImage as string)).toEqual({ ...size, hasAlpha: true });
    expect(pngHeader(adaptive?.backgroundImage as string)).toEqual({ ...size, hasAlpha: false });
  });

  it('Android zemin rengi uygulamanın koyu rengiyle (bg.inverse) aynıdır', () => {
    expect(adaptive?.backgroundColor?.toLowerCase()).toBe(colors.bg.inverse);
  });
});

describe('açılış ekranı', () => {
  it('beyaz zeminde 200 genişlikte kuş gösterir ve görsel saydamdır', () => {
    const options = pluginOptions(loadConfig({}), 'expo-splash-screen');

    expect(options).toEqual({
      image: './assets/images/splash-icon.png',
      imageWidth: STAGE,
      resizeMode: 'contain',
      backgroundColor: '#FFFFFF',
    });
    expect(STAGE).toBe(200);
    expect((options.backgroundColor as string).toLowerCase()).toBe(colors.bg.surface);
    expect(pngHeader(options.image as string)).toEqual({
      width: 1024,
      height: 1024,
      hasAlpha: true,
    });
  });
});

describe('veri kaynağı', () => {
  it('EXPO_PUBLIC_DATA_SOURCE tanımsızsa fixture; bilinmeyen değer de fixture', () => {
    const { getDataSource } =
      jest.requireActual<typeof import('@/config/data-source')>('@/config/data-source');
    delete process.env.EXPO_PUBLIC_DATA_SOURCE;
    expect(getDataSource()).toBe('fixture');
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'bilinmeyen';
    expect(getDataSource()).toBe('fixture');
  });
});
