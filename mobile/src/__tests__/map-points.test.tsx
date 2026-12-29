import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { StyleSheet } from 'react-native';

import HomeScreen from '@/app/index';
import { DEFAULT_REGION } from '@/config/default-region';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { PointsApiError } from '@/points/errors';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { mapMock } from '@/test/map-mock';
import { createWrapper } from '@/test/query-wrapper';

// Not: harita, router ve veri katmanı taklittir. Bölge olayı mock MapView'a elle verilir;
// gerçek harita olayları ve işaretçi dokunuşu cihazda doğrulanmadı.

const mockPush = jest.fn();
let mockSearchParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockSearchParams,
}));
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn() }));

const fetchPoints = jest.mocked(fetchPointsInBbox);
const VISIBLE = SAMPLE_POINT_ROWS.filter((r) => r.status !== 'rejected');

const renderHome = () => render(<HomeScreen />, { wrapper: createWrapper() });
// Bölge olayları harita hazır olup kamera doğrulanana kadar yok sayılır.
const ready = () =>
  act(async () => {
    screen.getByTestId('mock-map-view').props.onMapReady();
  });
const changeRegion = async (latitude: number) => {
  const onChange = screen.getByTestId('mock-map-view').props.onRegionChangeComplete;
  await act(async () => {
    onChange({ ...DEFAULT_REGION, latitude });
  });
};

beforeEach(() => {
  mockSearchParams = {};
  mockPush.mockClear();
  fetchPoints.mockReset();
  fetchPoints.mockResolvedValue([...SAMPLE_POINT_ROWS]);
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
    granted: true,
    status: 'granted',
    canAskAgain: true,
  } as Location.LocationPermissionResponse);
});
afterEach(() => jest.useRealTimers());

describe('harita nokta katmanı', () => {
  it('açılışta varsayılan bölgenin bbox değeriyle sorgular ve işaretçileri çizer', async () => {
    await renderHome();

    await waitFor(() => expect(screen.getAllByTestId('mock-marker')).toHaveLength(VISIBLE.length));
    expect(fetchPoints).toHaveBeenCalledTimes(1);
    const bbox = fetchPoints.mock.calls[0][0];
    expect(bbox.minLat).toBeLessThanOrEqual(
      DEFAULT_REGION.latitude - DEFAULT_REGION.latitudeDelta / 2,
    );
    expect(bbox.maxLat).toBeGreaterThanOrEqual(
      DEFAULT_REGION.latitude + DEFAULT_REGION.latitudeDelta / 2,
    );
  });

  it('harita hazır olunca gerçek görünür sınırlar okunur ve sorgulanır', async () => {
    await renderHome();
    await waitFor(() => expect(fetchPoints).toHaveBeenCalledTimes(1));
    fetchPoints.mockClear();
    mapMock.getMapBoundaries.mockResolvedValue({
      northEast: { latitude: 41.5, longitude: 40.5 },
      southWest: { latitude: 40.9, longitude: 39.7 },
    });

    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });

    await waitFor(() => expect(fetchPoints).toHaveBeenCalledTimes(1));
    const bbox = fetchPoints.mock.calls[0][0];
    expect(bbox.minLat).toBeLessThanOrEqual(40.9);
    expect(bbox.maxLat).toBeGreaterThanOrEqual(41.5);
    expect(bbox.minLng).toBeLessThanOrEqual(39.7);
    expect(bbox.maxLng).toBeGreaterThanOrEqual(40.5);
    expect(bbox.maxLat).toBeLessThan(41.6); // başlangıç bölgesi değil, okunan sınır
  });

  it('sınırlar okunamazsa çökmez, başlangıç sorgusu kalır', async () => {
    await renderHome();
    await waitFor(() => expect(fetchPoints).toHaveBeenCalledTimes(1));
    mapMock.getMapBoundaries.mockRejectedValue('desteklenmiyor');

    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });

    expect(fetchPoints).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('mock-map-view')).toBeTruthy();
  });

  it('bölge değişince ~300 ms sonra tek sorgu atar; o sürede önceki noktalar kalır', async () => {
    await renderHome();
    await waitFor(() => expect(screen.getAllByTestId('mock-marker').length).toBeGreaterThan(0));
    await ready();
    fetchPoints.mockClear();
    jest.useFakeTimers();

    await changeRegion(DEFAULT_REGION.latitude + 0.05);
    await changeRegion(DEFAULT_REGION.latitude + 0.06);
    await act(async () => {
      jest.advanceTimersByTime(299);
    });
    expect(fetchPoints).not.toHaveBeenCalled();
    expect(screen.getAllByTestId('mock-marker')).toHaveLength(VISIBLE.length);

    await act(async () => {
      jest.advanceTimersByTime(2);
    });
    await waitFor(() => expect(fetchPoints).toHaveBeenCalledTimes(1));
    const bbox = fetchPoints.mock.calls[0][0];
    expect(bbox.minLat).toBeLessThanOrEqual(
      DEFAULT_REGION.latitude + 0.06 - DEFAULT_REGION.latitudeDelta / 2,
    );
    expect(bbox.maxLat).toBeGreaterThanOrEqual(
      DEFAULT_REGION.latitude + 0.06 + DEFAULT_REGION.latitudeDelta / 2,
    );
  });

  it('işaretçiye dokununca nokta ayrıntısına gider', async () => {
    await renderHome();
    const markers = await screen.findAllByTestId('mock-marker');

    await fireEvent.press(markers[0]);

    expect(mockPush).toHaveBeenCalledWith(`/point/${VISIBLE[0].id}`);
  });

  it('işaretçi ve "Listede gör" çift basışa karşı korunur (tek geçiş)', async () => {
    await renderHome();
    const markers = await screen.findAllByTestId('mock-marker');

    await fireEvent.press(markers[0]);
    await fireEvent.press(markers[0]);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('"Listede gör" art arda basışta tek kez açılır', async () => {
    await renderHome();
    const button = screen.getByRole('button', { name: tr.points.list.open });

    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('"Listede gör" düğmesi: etiket, rol, ipucu, ikon, en az 44 pt; dokununca /points', async () => {
    await renderHome();

    const button = screen.getByRole('button', { name: tr.points.list.open });
    expect(button.props.accessibilityHint).toBe(tr.points.list.openHint);
    expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(44);
    expect(screen.getByTestId('icon-list', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(button);
    expect(mockPush).toHaveBeenCalledWith('/points');
  });

  it('veri yoksa "henüz nokta yok" mesajı görünür', async () => {
    fetchPoints.mockResolvedValue([]);
    await renderHome();

    expect(await screen.findByText(tr.points.empty)).toBeTruthy();
    expect(screen.queryAllByTestId('mock-marker')).toHaveLength(0);
  });

  it('yüklenirken yükleniyor metni görünür', async () => {
    fetchPoints.mockReturnValue(new Promise(() => {}));
    await renderHome();

    expect(screen.getByText(tr.points.loading)).toBeTruthy();
  });

  it('hata: eşlenen metin görünür, harita yine çalışır, "Tekrar dene" yeniden sorgular', async () => {
    fetchPoints.mockRejectedValueOnce(new PointsApiError('errors.notConfigured'));
    await renderHome();

    expect(await screen.findByText(tr.errors.notConfigured)).toBeTruthy();
    expect(screen.getByTestId('mock-map-view')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: tr.common.retry }));
    await waitFor(() => expect(screen.getAllByTestId('mock-marker').length).toBeGreaterThan(0));
  });
});
