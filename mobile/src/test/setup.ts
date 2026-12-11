// Tüm testlerde i18n başlatılmış olsun.
import '@/i18n';
import { mapMock } from './map-mock';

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

beforeEach(() => {
  mapMock.animateToRegion.mockClear();
  mapMock.getMapBoundaries.mockReset();
  mapMock.getMapBoundaries.mockRejectedValue(new Error('yok'));
});
