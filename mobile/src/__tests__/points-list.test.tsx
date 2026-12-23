import { useEffect as mockUseEffect } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { AccessibilityInfo, AppState, Platform, StyleSheet } from 'react-native';

import PointsScreen from '@/app/points';
import { CAMPUS_BBOX } from '@/config/campus';
import { DEFAULT_REGION } from '@/config/default-region';
import { ANNOUNCE_DELAY_MS } from '@/a11y/announce';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { PointsApiError } from '@/points/errors';
import type { BboxPointRow } from '@/points/types';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { createQueryClient } from '@/lib/query-client';
import { createWrapper } from '@/test/query-wrapper';

// Not: harita dışı ekran; konum, router ve erişilebilirlik duyurusu taklittir. Ekran okuyucunun
// gerçekte ne okuduğu ve dinamik yazı 2.0'daki görünüm cihazda doğrulanmadı.

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true, replace: jest.fn() }),
  useFocusEffect: (cb: () => void) => mockUseEffect(cb, [cb]),
}));
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn() }));

const fetchPoints = jest.mocked(fetchPointsInBbox);
const getPermission = jest.mocked(Location.getForegroundPermissionsAsync);
const getPosition = jest.mocked(Location.getCurrentPositionAsync);

const row = (over: Partial<BboxPointRow>): BboxPointRow => ({ ...SAMPLE_POINT_ROWS[0], ...over });
const C = DEFAULT_REGION;
// Konum: bölge merkezi. "yakın" merkezden ~11 m, "uzak" ~1,1 km.
const NEAR = row({
  id: 'near',
  type: 'elevator',
  description: 'Yakın',
  lat: C.latitude + 0.0001,
  lng: C.longitude,
});
const FAR = row({
  id: 'far',
  type: 'accessible_wc',
  description: 'Uzak',
  lat: C.latitude + 0.01,
  lng: C.longitude,
});
const MID = row({
  id: 'mid',
  type: 'ramp',
  description: 'Orta',
  status: 'pending',
  lat: C.latitude + 0.003,
  lng: C.longitude,
});
const REJ = row({ id: 'rej', status: 'rejected', description: 'Reddedilen' });

const renderScreen = () => render(<PointsScreen />, { wrapper: createWrapper() });
const permission = (granted: boolean) =>
  ({
    granted,
    status: granted ? 'granted' : 'denied',
    canAskAgain: false,
  }) as Location.LocationPermissionResponse;

let announce: jest.SpyInstance;
let setFocus: jest.SpyInstance;
beforeEach(() => {
  jest
    .spyOn(jest.requireActual<typeof import('react-native')>('react-native'), 'findNodeHandle')
    .mockReturnValue(42);
  setFocus = jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation(() => {});
  mockPush.mockClear();
  mockBack.mockClear();
  fetchPoints.mockReset();
  getPosition.mockClear();
  getPermission.mockResolvedValue(permission(true));
  getPosition.mockResolvedValue({
    coords: { latitude: C.latitude, longitude: C.longitude },
  } as Location.LocationObject);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  announce.mockClear();
  setFocus.mockClear();
});
afterEach(() => jest.restoreAllMocks());

const rowIds = () =>
  screen.getAllByTestId(/^point-row-/).map((n) => n.props.testID.replace('point-row-', ''));

describe('PointsScreen', () => {
  it('fixture modunda "Örnek veri" şeridi görünür; canlıda yok', async () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'fixture';
    const { unmount } = await renderScreen();
    expect(screen.getByTestId('sample-data-notice')).toBeTruthy();
    await unmount();
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
    await renderScreen();
    expect(screen.queryByTestId('sample-data-notice')).toBeNull();
  });

  it('başlık başlık rolünde, kampüsün tamamını (CAMPUS_BBOX) kapsayan kutuyla sorgulanır', async () => {
    fetchPoints.mockResolvedValue([NEAR]);
    await renderScreen();

    expect(screen.getByRole('header')).toHaveTextContent(tr.points.list.title);
    await screen.findByTestId('point-row-near');
    const bbox = fetchPoints.mock.calls[0][0];
    expect(bbox.minLat).toBeLessThanOrEqual(CAMPUS_BBOX.minLat);
    expect(bbox.maxLat).toBeGreaterThanOrEqual(CAMPUS_BBOX.maxLat);
    expect(bbox.minLng).toBeLessThanOrEqual(CAMPUS_BBOX.minLng);
    expect(bbox.maxLng).toBeGreaterThanOrEqual(CAMPUS_BBOX.maxLng);
  });

  it('ekran açılınca ekran okuyucu odağı başlığa gider', async () => {
    fetchPoints.mockResolvedValue([NEAR]);
    await renderScreen();

    await waitFor(() => expect(setFocus).toHaveBeenCalledWith(42));
  });

  it('konum izni varken uzaklık gösterir ve yakından uzağa sıralar (rejected yok)', async () => {
    fetchPoints.mockResolvedValue([FAR, MID, NEAR, REJ]);
    await renderScreen();

    await waitFor(() => expect(screen.getByText('Onaylı · 11 m')).toBeTruthy());
    expect(rowIds()).toEqual(['near', 'mid', 'far']);
    expect(screen.getByText(tr.points.list.sortedByDistance)).toBeTruthy();
    expect(screen.getByText('Onay bekliyor · 334 m')).toBeTruthy();
    expect(screen.getByText('Onaylı · 1,1 km')).toBeTruthy();
    expect(screen.queryByText('Reddedilen')).toBeNull();
  });

  it('konum izni yokken uzaklık yok, sıra tür sonra açıklama; konum okunmaz', async () => {
    getPermission.mockResolvedValue(permission(false));
    fetchPoints.mockResolvedValue([FAR, MID, NEAR]);
    await renderScreen();

    await screen.findByTestId('point-row-near');
    expect(rowIds()).toEqual(['near', 'far', 'mid']); // Asansör, Engelli WC, Rampa
    expect(screen.getByText(tr.points.list.sortedByType)).toBeTruthy();
    expect(screen.queryByText(/ m$/)).toBeNull();
    expect(screen.queryByText(/km$/)).toBeNull();
    expect(getPosition).not.toHaveBeenCalled();
  });

  it('satır: tek dokunma hedefi, button rolü, okunur etiket; dokununca ayrıntıya gider', async () => {
    getPermission.mockResolvedValue(permission(false));
    fetchPoints.mockResolvedValue([MID]);
    await renderScreen();

    const rowEl = await screen.findByRole('button', { name: 'Rampa, Orta, Onay bekliyor' });
    expect(rowEl.props.testID).toBe('point-row-mid');
    expect(StyleSheet.flatten(rowEl.props.style).minHeight).toBeGreaterThanOrEqual(44);
    // Tekrarlayan ipucu yok (etiket zaten ayrıntıyı söyler).
    expect(rowEl.props.accessibilityHint).toBeUndefined();
    await fireEvent.press(rowEl);
    expect(mockPush).toHaveBeenCalledWith('/point/mid');
  });

  it('satıra art arda (çift) basış ayrıntıyı yalnızca bir kez açar', async () => {
    getPermission.mockResolvedValue(permission(false));
    fetchPoints.mockResolvedValue([MID]);
    await renderScreen();

    const rowEl = await screen.findByTestId('point-row-mid');
    await fireEvent.press(rowEl);
    await fireEvent.press(rowEl);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('odaklanan satırda kalın dış çizgi görünür', async () => {
    getPermission.mockResolvedValue(permission(false));
    fetchPoints.mockResolvedValue([MID]);
    await renderScreen();

    const rowEl = await screen.findByTestId('point-row-mid');
    expect(StyleSheet.flatten(rowEl.props.style).outlineWidth).toBeUndefined();
    await fireEvent(rowEl, 'focus');
    expect(StyleSheet.flatten(screen.getByTestId('point-row-mid').props.style).outlineWidth).toBe(
      4,
    );
    await fireEvent(rowEl, 'blur');
    expect(
      StyleSheet.flatten(screen.getByTestId('point-row-mid').props.style).outlineWidth,
    ).toBeUndefined();
  });

  it('konum yanıtı gelene kadar yükleniyor; sonra yakından uzağa sıralı, sıra bir daha değişmez', async () => {
    let resolvePosition: (v: Location.LocationObject) => void = () => {};
    getPosition.mockReturnValue(new Promise((r) => (resolvePosition = r)));
    fetchPoints.mockResolvedValue([FAR, NEAR]);
    await renderScreen();

    await waitFor(() => expect(fetchPoints).toHaveBeenCalled());
    // Veri geldi ama konum yok: liste gösterilmez (sonradan yeniden sıralanmasın).
    expect(screen.getByText(tr.points.loading)).toBeTruthy();
    expect(screen.queryByTestId('points-list')).toBeNull();

    await act(async () => {
      resolvePosition({
        coords: { latitude: C.latitude, longitude: C.longitude },
      } as Location.LocationObject);
    });
    await screen.findByTestId('points-list');
    expect(rowIds()).toEqual(['near', 'far']);
    expect(screen.getByText(tr.points.list.sortedByDistance)).toBeTruthy();
  });

  it('konum alınamazsa türe göre sıralı gösterilir', async () => {
    getPosition.mockRejectedValue(new Error('x'));
    fetchPoints.mockResolvedValue([FAR, NEAR]);
    await renderScreen();

    await screen.findByTestId('points-list');
    expect(screen.getByText(tr.points.list.sortedByType)).toBeTruthy();
    expect(rowIds()).toEqual(['near', 'far']);
  });

  it('liste bir kez gösterilince izin sonradan verilse de yeniden sıralanmaz', async () => {
    let onAppState: (s: string) => void = () => {};
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _type: string,
      handler: (s: string) => void,
    ) => {
      onAppState = handler;
      return { remove: jest.fn() };
    }) as never);
    getPermission.mockResolvedValue(permission(false));
    fetchPoints.mockResolvedValue([FAR, NEAR]);
    await renderScreen();
    await screen.findByTestId('points-list');
    expect(screen.getByText(tr.points.list.sortedByType)).toBeTruthy();

    getPermission.mockResolvedValue(permission(true));
    await act(async () => onAppState('active'));
    await waitFor(() => expect(getPosition).toHaveBeenCalled());

    expect(screen.getByText(tr.points.list.sortedByType)).toBeTruthy();
    expect(screen.queryByText(tr.points.list.sortedByDistance)).toBeNull();
    expect(screen.queryByText(/ m$/)).toBeNull();
  });

  it('izinliyken etikete "X metre" eklenir', async () => {
    fetchPoints.mockResolvedValue([NEAR]);
    await renderScreen();

    expect(
      await screen.findByRole('button', { name: 'Asansör, Yakın, Onaylı, 11 metre' }),
    ).toBeTruthy();
  });

  it('satır metinleri 2.0 yazı ölçeğine izin verir', async () => {
    getPermission.mockResolvedValue(permission(false));
    fetchPoints.mockResolvedValue([NEAR]);
    await renderScreen();

    for (const text of ['Asansör', 'Yakın', 'Onaylı']) {
      const el = await screen.findByText(text);
      expect(el.props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(2);
    }
  });

  it('yükleniyor: metin görünür ve duyurulur (iOS)', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    fetchPoints.mockReturnValue(new Promise(() => {}));
    await renderScreen();

    expect(screen.getByText(tr.points.loading)).toBeTruthy();
    // Ekran geçişiyle çakışmasın diye duyuru gecikmeli; unmount'ta iptal edilir.
    expect(announce).not.toHaveBeenCalled();
    await waitFor(() => expect(announce).toHaveBeenCalledWith(tr.points.loading), {
      timeout: ANNOUNCE_DELAY_MS * 6,
    });
  });

  it('yükleniyor duyurusu gecikmeden önce unmount olursa gönderilmez', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    fetchPoints.mockReturnValue(new Promise(() => {}));
    const view = await renderScreen();

    await view.unmount();
    await new Promise((r) => setTimeout(r, 600));
    expect(announce).not.toHaveBeenCalled();
  });

  it('boş: mesaj görünür ve duyurulur; Android canlı bölge', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    fetchPoints.mockResolvedValue([REJ]);
    await renderScreen();

    const msg = await screen.findByText(tr.points.list.empty);
    expect(screen.queryByText(tr.points.empty)).toBeNull();
    let live = false;
    for (let n: typeof msg.parent = msg; n; n = n.parent) {
      if (n.props.accessibilityLiveRegion === 'polite') live = true;
    }
    expect(live).toBe(true);
  });

  it('hata: eşlenen metin, "Tekrar dene" yeniden sorgular', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    fetchPoints.mockRejectedValueOnce(new PointsApiError('errors.network'));
    await renderScreen();

    expect(await screen.findByText(tr.errors.network)).toBeTruthy();
    await waitFor(() => expect(announce).toHaveBeenCalledWith(tr.errors.network), {
      timeout: ANNOUNCE_DELAY_MS * 6,
    });

    fetchPoints.mockResolvedValue([NEAR]);
    await fireEvent.press(screen.getByRole('button', { name: tr.common.retry }));
    expect(await screen.findByTestId('point-row-near')).toBeTruthy();
  });

  it('"Tekrar dene" sonrası odak yeni durum kutusuna / listeye verilir', async () => {
    fetchPoints.mockRejectedValueOnce(new PointsApiError('errors.network'));
    await renderScreen();
    await screen.findByText(tr.errors.network);
    await waitFor(() => expect(setFocus).toHaveBeenCalled()); // ekran açılış odağı
    setFocus.mockClear();

    fetchPoints.mockResolvedValue([NEAR]);
    await fireEvent.press(screen.getByRole('button', { name: tr.common.retry }));
    await screen.findByTestId('point-row-near');

    await waitFor(() => expect(setFocus).toHaveBeenCalledWith(42));
  });

  it('Android: canlı bölge yalnızca metin görünümünde, "Tekrar dene" dışında', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    fetchPoints.mockRejectedValueOnce(new PointsApiError('errors.network'));
    await renderScreen();

    const text = await screen.findByText(tr.errors.network);
    let inLive = false;
    for (let n: typeof text.parent = text; n; n = n.parent) {
      if (n.props.accessibilityLiveRegion === 'polite') inLive = true;
    }
    expect(inLive).toBe(true);
    const retry = screen.getByRole('button', { name: tr.common.retry });
    for (let n: typeof retry.parent = retry; n; n = n.parent) {
      expect(n.props.accessibilityLiveRegion).toBeUndefined();
    }
  });

  it('yenileme hatası önbellekteki listeyi gizlemez: liste kalır, üstüne hata kartı gelir', async () => {
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    fetchPoints.mockResolvedValueOnce([NEAR]);
    await render(
      <QueryClientProvider client={client}>
        <PointsScreen />
      </QueryClientProvider>,
    );
    await screen.findByTestId('point-row-near');

    fetchPoints.mockRejectedValue(new PointsApiError('errors.network'));
    await act(async () => {
      await client.refetchQueries();
    });

    expect(await screen.findByText(tr.errors.network)).toBeTruthy();
    expect(screen.getByTestId('point-row-near')).toBeTruthy();
    expect(screen.getByRole('button', { name: tr.common.retry })).toBeTruthy();
  });

  it('geri düğmesi etiketli ve en az 44x44', async () => {
    fetchPoints.mockResolvedValue([]);
    await renderScreen();

    const back = screen.getByRole('button', { name: tr.common.back });
    const style = StyleSheet.flatten(back.props.style);
    expect(style.width).toBeGreaterThanOrEqual(44);
    expect(style.height).toBeGreaterThanOrEqual(44);
    await fireEvent.press(back);
    expect(mockBack).toHaveBeenCalled();
  });
});
