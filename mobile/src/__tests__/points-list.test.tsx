import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';

import PointsScreen from '@/app/points';
import { DEFAULT_REGION } from '@/config/default-region';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { PointsApiError } from '@/points/errors';
import type { BboxPointRow } from '@/points/types';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { createWrapper } from '@/test/query-wrapper';

// Not: harita dışı ekran; konum, router ve erişilebilirlik duyurusu taklittir. Ekran okuyucunun
// gerçekte ne okuduğu ve dinamik yazı 2.0'daki görünüm cihazda doğrulanmadı.

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true, replace: jest.fn() }),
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
beforeEach(() => {
  mockPush.mockClear();
  mockBack.mockClear();
  fetchPoints.mockReset();
  getPosition.mockClear();
  getPermission.mockResolvedValue(permission(true));
  getPosition.mockResolvedValue({
    coords: { latitude: C.latitude, longitude: C.longitude },
  } as Location.LocationObject);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const rowIds = () =>
  screen.getAllByTestId(/^point-row-/).map((n) => n.props.testID.replace('point-row-', ''));

describe('PointsScreen', () => {
  it('başlık başlık rolünde, kampüsün tamamını kapsayan bölgeyle sorgulanır', async () => {
    fetchPoints.mockResolvedValue([NEAR]);
    await renderScreen();

    expect(screen.getByRole('header')).toHaveTextContent(tr.points.list.title);
    await screen.findByTestId('point-row-near');
    const bbox = fetchPoints.mock.calls[0][0];
    expect(bbox.minLat).toBeLessThanOrEqual(C.latitude - C.latitudeDelta / 2);
    expect(bbox.maxLat).toBeGreaterThanOrEqual(C.latitude + C.latitudeDelta / 2);
    expect(bbox.minLng).toBeLessThanOrEqual(C.longitude - C.longitudeDelta / 2);
    expect(bbox.maxLng).toBeGreaterThanOrEqual(C.longitude + C.longitudeDelta / 2);
  });

  it('konum izni varken uzaklık gösterir ve yakından uzağa sıralar (rejected yok)', async () => {
    fetchPoints.mockResolvedValue([FAR, MID, NEAR, REJ]);
    await renderScreen();

    await waitFor(() => expect(screen.getByText('Onaylı · 11 m')).toBeTruthy());
    expect(rowIds()).toEqual(['near', 'mid', 'far']);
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
    await fireEvent.press(rowEl);
    expect(mockPush).toHaveBeenCalledWith('/point/mid');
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
    expect(announce).toHaveBeenCalledWith(tr.points.loading);
  });

  it('boş: mesaj görünür ve duyurulur; Android canlı bölge', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    fetchPoints.mockResolvedValue([REJ]);
    await renderScreen();

    const msg = await screen.findByText(tr.points.empty);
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
    expect(announce).toHaveBeenCalledWith(tr.errors.network);

    fetchPoints.mockResolvedValue([NEAR]);
    await fireEvent.press(screen.getByRole('button', { name: tr.common.retry }));
    expect(await screen.findByTestId('point-row-near')).toBeTruthy();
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
