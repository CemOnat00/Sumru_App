import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { AppState, StyleSheet } from 'react-native';

import HomeScreen from '@/app/index';
import { CAMPUS_BBOX } from '@/config/campus';
import { DEFAULT_REGION } from '@/config/default-region';
import tr from '@/i18n/locales/tr.json';
import { createQueryClient } from '@/lib/query-client';
import { fetchPointsInBbox } from '@/points/api';
import { roundBbox } from '@/points/bbox';
import { PointsApiError } from '@/points/errors';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { ProfileProvider } from '@/profile/ProfileProvider';
import { createWrapper } from '@/test/query-wrapper';

// Not: harita, router ve veri katmanı taklittir. Bölge olayı mock MapView'a elle verilir;
// gerçek harita olayları ve işaretçi dokunuşu cihazda doğrulanmadı.

const mockPush = jest.fn();
let mockSearchParams: Record<string, string> = {};
// Ekranın odak etkileri ve temizleyicileri saklanır; "yeniden odaklanma" etkileri yeniden çağırır.
type FocusEffect = () => void | (() => void);
const mockFocusCallbacks = new Set<FocusEffect>();
const mockFocusCleanups: (() => void)[] = [];
const mockFocusEffect = (cb: FocusEffect) =>
  jest.requireActual<typeof import('react')>('react').useEffect(() => {
    mockFocusCallbacks.add(cb);
    const cleanup = cb();
    return () => {
      mockFocusCallbacks.delete(cb);
      cleanup?.();
    };
  }, [cb]);
const focusScreen = () =>
  act(async () => {
    mockFocusCleanups.splice(0).forEach((c) => c());
    mockFocusCallbacks.forEach((cb) => {
      const cleanup = cb();
      if (cleanup) mockFocusCleanups.push(cleanup);
    });
  });
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (cb: () => void) => mockFocusEffect(cb),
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
  it('açılışta kampüsün tamamını (CAMPUS_BBOX) sorgular ve işaretçileri çizer', async () => {
    await renderHome();

    await waitFor(() => expect(screen.getAllByTestId('mock-marker')).toHaveLength(VISIBLE.length));
    expect(fetchPoints).toHaveBeenCalledTimes(1);
    expect(fetchPoints).toHaveBeenCalledWith(roundBbox(CAMPUS_BBOX));
  });

  it('yakınlaştırma ve kaydırma yeni sorgu atmaz; işaretçiler yeniden bağlanmaz', async () => {
    jest.useFakeTimers();
    await renderHome();
    await waitFor(() => expect(screen.getAllByTestId('mock-marker')).toHaveLength(VISIBLE.length));
    await ready();
    // Dondurulmuş işaretçi yeniden bağlansaydı izleme tekrar açılırdı.
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });

    await changeRegion(DEFAULT_REGION.latitude + 0.05);
    await changeRegion(DEFAULT_REGION.latitude - 0.3);
    await fireEvent.press(screen.getByRole('button', { name: tr.map.controls.zoomIn }));
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });

    expect(fetchPoints).toHaveBeenCalledTimes(1);
    const markers = screen.getAllByTestId('mock-marker');
    expect(markers).toHaveLength(VISIBLE.length);
    expect(markers.every((m) => m.props.tracksViewChanges === false)).toBe(true);
  });

  it('odaklanınca taze veri için istek atılmaz', async () => {
    await renderHome();
    await screen.findAllByTestId('mock-marker');

    await focusScreen();

    expect(fetchPoints).toHaveBeenCalledTimes(1);
  });

  it('odaklanınca eski veri yenilenir; o sırada noktalar kalır, yükleniyor yazısı çıkmaz', async () => {
    jest.useFakeTimers();
    await renderHome();
    await screen.findAllByTestId('mock-marker');
    let resolve!: (rows: typeof SAMPLE_POINT_ROWS) => void;
    fetchPoints.mockReturnValue(new Promise((r) => (resolve = r as typeof resolve)));
    // staleTime (30 sn) dolsun.
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });
    expect(fetchPoints).toHaveBeenCalledTimes(1);

    await focusScreen();

    expect(fetchPoints).toHaveBeenCalledTimes(2);
    expect(screen.getAllByTestId('mock-marker')).toHaveLength(VISIBLE.length);
    expect(screen.queryByText(tr.points.loading)).toBeNull();
    await act(async () => resolve(SAMPLE_POINT_ROWS.slice(0, 1)));
    await waitFor(() => expect(screen.getAllByTestId('mock-marker')).toHaveLength(1));
  });

  it('yenileme hata verirse eldeki noktaların üstüne hata kartı çıkmaz', async () => {
    jest.useFakeTimers();
    await renderHome();
    await screen.findAllByTestId('mock-marker');
    fetchPoints.mockRejectedValue(new PointsApiError('errors.notConfigured'));
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });

    await focusScreen();

    expect(fetchPoints).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('map-points-error')).toBeNull();
    expect(screen.getAllByTestId('mock-marker')).toHaveLength(VISIBLE.length);
  });

  it('arka plandan dönünce yalnızca eskimiş veri yenilenir; abonelik temizlenir', async () => {
    const handlers = new Set<(state: string) => void>();
    // Geri yüklenmez: RN jest taklidinde mockRestore dönüş değerini de siler.
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      handler: (state: string) => void,
    ) => {
      handlers.add(handler);
      return { remove: () => handlers.delete(handler) };
    }) as never);
    const resume = () => act(async () => handlers.forEach((h) => h('active')));
    jest.useFakeTimers();
    await renderHome();
    await screen.findAllByTestId('mock-marker');
    await resume();
    expect(fetchPoints).toHaveBeenCalledTimes(1);
    // Zamanlayıcılar arka planda durur: yalnızca saat ilerler.
    jest.setSystemTime(Date.now() + 31_000);
    await resume();
    expect(fetchPoints).toHaveBeenCalledTimes(2);

    await screen.unmount();
    mockFocusCleanups.splice(0).forEach((c) => c());
    expect(handlers.size).toBe(0);
  });

  it('nokta ekleme sonrası geçersiz kılma (["points"]) haritadaki noktaları yeniler', async () => {
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    await render(
      <QueryClientProvider client={client}>
        <ProfileProvider>
          <HomeScreen />
        </ProfileProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getAllByTestId('mock-marker')).toHaveLength(VISIBLE.length));
    fetchPoints.mockResolvedValue(SAMPLE_POINT_ROWS.slice(0, 1));

    await act(async () => {
      await client.invalidateQueries({ queryKey: ['points'] });
    });

    await waitFor(() => expect(screen.getAllByTestId('mock-marker')).toHaveLength(1));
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
