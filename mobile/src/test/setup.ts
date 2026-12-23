// Tüm testlerde i18n başlatılmış olsun.
import AsyncStorage from '@react-native-async-storage/async-storage';

import '@/i18n';
import { clearHerePosition } from '@/route/here-position';
import { mapMock } from './map-mock';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-image-manipulator', () => {
  const makeRef = (width: number, height: number) => ({
    width,
    height,
    saveAsync: jest.fn(async () => ({ uri: 'file:///processed.jpg', width, height })),
  });
  const manipulate = jest.fn(() => {
    let w = 3200;
    let h = 2400;
    const ctx: { resize: jest.Mock; renderAsync: jest.Mock } = {
      resize: jest.fn((size: { width?: number; height?: number }) => {
        if (size.width) {
          h = Math.round((h * size.width) / w);
          w = size.width;
        } else if (size.height) {
          w = Math.round((w * size.height) / h);
          h = size.height;
        }
        return ctx;
      }),
      renderAsync: jest.fn(async () => makeRef(w, h)),
    };
    return ctx;
  });
  return {
    ImageManipulator: { manipulate },
    SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  };
});

// Testler varsayılan olarak canlı veri yolunu (taklit Supabase) kullanır; fixture testleri kendisi ayarlar.
process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
// Her testten sonra env varsayılana döner; testlerde elle geri alma yapılmaz.
afterEach(() => {
  process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
});

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted' })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

// Native modüller testlerde taklit edilir; cihazda çizim burada doğrulanmaz.
jest.mock('react-native-maps', () => {
  const { createElement, useImperativeHandle } =
    jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { mapMock } = jest.requireActual<typeof import('./map-mock')>('./map-mock');
  const make = (testID: string) => {
    const Mock = (props: Record<string, unknown>) => createElement(View, { testID, ...props });
    Mock.displayName = testID;
    return Mock;
  };
  // MapView: ref üzerinden animateToRegion çağrıları mapMock'a kaydedilir.
  const MockMapView = ({ ref, ...props }: Record<string, unknown>) => {
    useImperativeHandle(ref as never, () => ({
      animateToRegion: mapMock.animateToRegion,
      getMapBoundaries: mapMock.getMapBoundaries,
      fitToCoordinates: mapMock.fitToCoordinates,
    }));
    return createElement(View, { testID: 'mock-map-view', ...props });
  };
  MockMapView.displayName = 'mock-map-view';
  return {
    __esModule: true,
    default: MockMapView,
    Polyline: make('mock-polyline'),
    Marker: make('mock-marker'),
    PROVIDER_GOOGLE: 'google',
  };
});

jest.mock('expo-location', () => ({
  PermissionStatus: { UNDETERMINED: 'undetermined', GRANTED: 'granted', DENIED: 'denied' },
  getForegroundPermissionsAsync: jest.fn(async () => ({
    granted: true,
    status: 'granted',
    canAskAgain: true,
  })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    granted: true,
    status: 'granted',
    canAskAgain: true,
  })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  Accuracy: { Balanced: 3 },
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 10, longitude: 20 } })),
}));

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    __clear: () => store.clear(),
  };
});

// Varsayılan: profil sorusu daha önce gösterilmiş (ana ekran testleri onboarding'e yönlenmesin).
// Onboarding testleri anahtarı kendisi siler.
// Önceki testten kalan mockXOnce kuyrukları sıfırlanır; başlangıç implementasyonu korunur.
const storageMocks = (['getItem', 'setItem'] as const).map((name) => {
  const mock = jest.mocked(AsyncStorage[name]) as jest.Mock;
  return { mock, impl: mock.getMockImplementation() };
});

beforeEach(async () => {
  clearHerePosition();
  storageMocks.forEach(({ mock, impl }) => {
    mock.mockReset();
    if (impl) mock.mockImplementation(impl);
  });
  await AsyncStorage.clear();
  await AsyncStorage.setItem('sumru.onboarding.profileAsked.v1', 'true');
  mapMock.animateToRegion.mockClear();
  mapMock.getMapBoundaries.mockReset();
  mapMock.fitToCoordinates.mockClear();
  mapMock.getMapBoundaries.mockRejectedValue(new Error('yok'));
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- test arası güvenli depo sıfırlama
  const secureStore = require('expo-secure-store') as {
    __clear?: () => void;
    getItemAsync: jest.Mock;
    setItemAsync: jest.Mock;
    deleteItemAsync: jest.Mock;
  };
  secureStore.__clear?.();
  secureStore.getItemAsync.mockClear();
  secureStore.setItemAsync.mockClear();
  secureStore.deleteItemAsync.mockClear();
});
