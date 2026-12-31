import { act, render, screen, waitFor } from '@testing-library/react-native';

import { AccessibilityInfo, Platform } from 'react-native';

import HomeScreen from '@/app/index';
import { FOCUS_MAX_DELTA } from '@/config/campus';
import { DEFAULT_REGION } from '@/config/default-region';
import { ANNOUNCE_DELAY_MS } from '@/a11y/announce';
import tr from '@/i18n/locales/tr.json';
import { mapMock } from '@/test/map-mock';
import { createWrapper } from '@/test/query-wrapper';

let mockSearchParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockSearchParams,
}));
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn(async () => []) }));

const renderHome = () => render(<HomeScreen />, { wrapper: createWrapper() });
beforeEach(() => {
  mockSearchParams = {};
});

describe('harita odak parametresi (Haritada göster)', () => {
  it('geçerli parametre haritayı noktaya ortalar', async () => {
    mockSearchParams = { focusLat: '40.1', focusLng: '39.2', focusId: 'x', focusTick: '1' };
    await renderHome();
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });

    await waitFor(() => expect(mapMock.animateToRegion).toHaveBeenCalled());
    expect(mapMock.animateToRegion.mock.calls[0][0]).toMatchObject({
      latitude: 40.1,
      longitude: 39.2,
    });
  });

  it('hedef harita hazır olmadan gelirse kaybolmaz: hazır olunca uygulanır', async () => {
    mockSearchParams = { focusLat: '40.1', focusLng: '39.2', focusId: 'x', focusTick: '1' };
    await renderHome();
    expect(mapMock.animateToRegion).not.toHaveBeenCalled();

    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    await waitFor(() => expect(mapMock.animateToRegion).toHaveBeenCalledTimes(1));
  });

  it('çok geniş görünüm en fazla FOCUS_MAX_DELTA yakınlığına iner; yakınsa korunur', async () => {
    mockSearchParams = { focusLat: '40.1', focusLng: '39.2' };
    await renderHome();
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    await waitFor(() => expect(mapMock.animateToRegion).toHaveBeenCalledTimes(1));
    const region = mapMock.animateToRegion.mock.calls[0][0];
    expect(region.latitudeDelta).toBe(FOCUS_MAX_DELTA);
    expect(region.longitudeDelta).toBe(FOCUS_MAX_DELTA);
  });

  it('odak sonrası "Harita seçilen noktaya ortalandı" görünür ve iOS\'ta duyurulur', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    mockSearchParams = { focusLat: '40.1', focusLng: '39.2' };
    await renderHome();
    expect(screen.getByTestId('focus-notice')).toHaveTextContent(tr.map.focused);
    await waitFor(() => expect(announce).toHaveBeenCalledWith(tr.map.focused), {
      timeout: ANNOUNCE_DELAY_MS * 6,
    });
  });

  it('geçersiz veya eksik parametre yok sayılır', async () => {
    mockSearchParams = { focusLat: 'abc', focusLng: '39.2' };
    await renderHome();
    expect(mapMock.animateToRegion).not.toHaveBeenCalled();
  });

  it('parametre yokken harita kaymaz', async () => {
    await renderHome();
    expect(mapMock.animateToRegion).not.toHaveBeenCalled();
    expect(DEFAULT_REGION).toBeTruthy();
  });

  it('fixture modunda "Örnek veri" şeridi görünür; canlıda yok', async () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
    const { unmount } = await renderHome();
    expect(screen.getByTestId('sample-data-notice')).toHaveTextContent(tr.points.sampleData);
    await unmount();
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
    await renderHome();
    expect(screen.queryByTestId('sample-data-notice')).toBeNull();
  });
});
