import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import HomeScreen from '@/app/index';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { mapMock } from '@/test/map-mock';
import { createWrapper } from '@/test/query-wrapper';

// Not: harita ve router taklittir; blur, useFocusEffect temizleyicisi elle çağrılarak taklit edilir.

let mockSearchParams: Record<string, string> = {};
let mockBlur: (() => void) | undefined;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (effect: () => () => void) => {
    mockBlur = effect();
  },
  useLocalSearchParams: () => mockSearchParams,
}));
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn() }));
const fetchPoints = jest.mocked(fetchPointsInBbox);

const FOCUS = { focusLat: '40.1', focusLng: '39.2', focusId: 'x', focusTick: '1' };
const renderHome = () => render(<HomeScreen />, { wrapper: createWrapper() });
const mapView = () => screen.getByTestId('mock-map-view');
const ready = () =>
  act(async () => {
    mapView().props.onMapReady();
  });
const pointsShown = () => waitFor(() => screen.getAllByTestId('mock-marker'));

beforeEach(() => {
  mockSearchParams = {};
  mockBlur = undefined;
  fetchPoints.mockReset();
  fetchPoints.mockResolvedValue([...SAMPLE_POINT_ROWS]);
});

describe('ana harita açılışı', () => {
  it('ilk nokta yanıtında bir kez noktalara sığar; sonraki sorgular oynatmaz', async () => {
    await renderHome();
    await ready();
    await pointsShown();
    await waitFor(() => expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1));
    expect(mapMock.fitToCoordinates.mock.lastCall![1].animated).toBe(false);

    fetchPoints.mockResolvedValue(SAMPLE_POINT_ROWS.slice(0, 1));
    await act(async () => {
      mapView().props.onRegionChangeComplete({
        latitude: 41.2,
        longitude: 39.8,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      });
    });
    await waitFor(() => expect(fetchPoints).toHaveBeenCalledTimes(2));
    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1);
  });

  it('odak parametresi varken sığdırmaz', async () => {
    mockSearchParams = FOCUS;
    await renderHome();
    await ready();
    await pointsShown();

    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
  });

  it('parmakla sürükleme sürerken gelen ilk yanıt haritayı oynatmaz', async () => {
    let resolve!: (rows: typeof SAMPLE_POINT_ROWS) => void;
    fetchPoints.mockReturnValue(new Promise((r) => (resolve = r as typeof resolve)));
    await renderHome();
    await ready();
    await act(async () => mapView().props.onRegionChangeStart({}, { isGesture: true }));
    await act(async () => resolve(SAMPLE_POINT_ROWS));
    await pointsShown();

    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
  });

  it('kullanıcı önce denetim kullandıysa sığdırmaz', async () => {
    let resolve!: (rows: typeof SAMPLE_POINT_ROWS) => void;
    fetchPoints.mockReturnValue(new Promise((r) => (resolve = r as typeof resolve)));
    await renderHome();
    await ready();
    await fireEvent.press(screen.getByRole('button', { name: tr.map.controls.zoomIn }));
    await act(async () => resolve(SAMPLE_POINT_ROWS));
    await pointsShown();

    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
  });
});

describe('"Ortalandı" kartı', () => {
  const card = () => screen.queryByTestId('focus-notice');

  it('ekrandan ayrılınca kalkar; aynı noktaya yeniden basışta yeniden gelir', async () => {
    mockSearchParams = FOCUS;
    const { rerender } = await renderHome();
    expect(card()).toHaveTextContent(tr.map.focused);

    await act(async () => mockBlur!());
    expect(card()).toBeNull();

    mockSearchParams = { ...FOCUS, focusTick: '2' };
    await rerender(<HomeScreen />);
    expect(card()).toHaveTextContent(tr.map.focused);
  });

  it('parmakla kaydırınca kalkar; programlı bölge değişiminde kalır', async () => {
    mockSearchParams = FOCUS;
    await renderHome();
    await ready();
    const region = { latitude: 40.1, longitude: 39.2, latitudeDelta: 0.004, longitudeDelta: 0.004 };

    await act(async () => mapView().props.onRegionChangeComplete(region, { isGesture: false }));
    expect(card()).not.toBeNull();
    await act(async () => mapView().props.onRegionChangeComplete(region, { isGesture: true }));
    expect(card()).toBeNull();
  });

  it('kart kalkınca harita dolgusu küçülmez (kamera zıplamaz), sonraki değişimler uygulanır', async () => {
    mockSearchParams = FOCUS;
    await renderHome();
    const overlay = (height: number) =>
      act(async () => {
        screen.getByTestId('home-overlay').props.onLayout({ nativeEvent: { layout: { height } } });
      });
    await overlay(300);

    await act(async () => mockBlur!());
    await overlay(240);
    expect(mapView().props.mapPadding.top).toBe(300);

    await overlay(260);
    expect(mapView().props.mapPadding.top).toBe(260);
  });

  const overlayTo = (height: number) =>
    act(async () => {
      screen.getByTestId('home-overlay').props.onLayout({ nativeEvent: { layout: { height } } });
    });

  it.each([
    ['"Konumuma git"', () => fireEvent.press(screen.getByTestId('map-control-locate'))],
    [
      'yeni odak',
      async (rerender: (ui: React.ReactElement) => Promise<void>) => {
        mockSearchParams = { ...FOCUS, focusTick: '2' };
        await rerender(<HomeScreen />);
      },
    ],
  ])('%s: tutulan dolgu kamera oynamadan gerçek yüksekliğe eşitlenir', async (_name, move) => {
    mockSearchParams = FOCUS;
    const { rerender } = await renderHome();
    await ready();
    await overlayTo(300);
    await act(async () => mockBlur!());
    await overlayTo(240);
    const paddingAtMove: number[] = [];
    mapMock.animateToRegion.mockImplementation(() =>
      paddingAtMove.push(mapView().props.mapPadding.top),
    );

    await act(async () => {
      await move(rerender);
    });

    await waitFor(() => expect(paddingAtMove).toEqual([240]));
    mapMock.animateToRegion.mockReset();
  });

  it('dolgu yerleşim olayı gelmeden tutulduysa kamera hareketinden sonraki küçülme yutulmaz', async () => {
    mockSearchParams = FOCUS;
    await renderHome();
    await ready();
    await overlayTo(300);
    // Üst alan yükseklik sınırında: kart kalkınca yerleşim olayı gelmez.
    await act(async () => mockBlur!());

    await fireEvent.press(screen.getByTestId('map-control-locate'));
    await overlayTo(260);

    expect(mapView().props.mapPadding.top).toBe(260);
  });

  it('"Konumuma git"e basınca kalkar', async () => {
    mockSearchParams = FOCUS;
    await renderHome();

    await fireEvent.press(screen.getByRole('button', { name: tr.map.controls.locate }));

    expect(card()).toBeNull();
  });
});
