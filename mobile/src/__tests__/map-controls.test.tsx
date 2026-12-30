import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';

import HomeScreen from '@/app/index';
import { MapControls, SumruMap } from '@/components/map';
import { createWrapper } from '@/test/query-wrapper';
import { DEFAULT_REGION } from '@/config/default-region';
import { ANNOUNCE_DELAY_MS } from '@/a11y/announce';
import tr from '@/i18n/locales/tr.json';
import { mapMock } from '@/test/map-mock';

// Not: harita ve expo-location taklittir; düğmelerin cihazda konumu ve ekran okuyucu
// davranışı doğrulanmadı.

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn(async () => []) }));

const getPermission = jest.mocked(Location.getForegroundPermissionsAsync);
const getPosition = jest.mocked(Location.getCurrentPositionAsync);
const response = (granted: boolean) =>
  ({
    granted,
    status: granted ? 'granted' : 'denied',
    canAskAgain: false,
  }) as Location.LocationPermissionResponse;

// Nokta durum mesajları (yükleniyor/boş) de duyurulur; konum duyuruları ayrı sayılır.
const locationAnnounces = (announce: jest.SpyInstance) =>
  announce.mock.calls.filter(([m]) => m !== tr.points.loading && m !== tr.points.empty);

const button = (name: string) => screen.getByRole('button', { name });

describe('harita düğmeleri', () => {
  beforeEach(() => {
    getPermission.mockResolvedValue(response(true));
    getPosition.mockClear();
  });

  it('üç düğme: etiket, rol ve 48x48 boyut', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    for (const name of [tr.map.controls.zoomIn, tr.map.controls.zoomOut, tr.map.controls.locate]) {
      const style = StyleSheet.flatten(button(name).props.style);
      expect(style.width).toBe(48);
      expect(style.height).toBe(48);
    }
  });

  it('yakınlaştır/uzaklaştır görünür alanı yarıya/ikiye katlar', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    await fireEvent.press(button(tr.map.controls.zoomIn));
    expect(mapMock.animateToRegion).toHaveBeenLastCalledWith(
      expect.objectContaining({
        latitude: DEFAULT_REGION.latitude,
        latitudeDelta: DEFAULT_REGION.latitudeDelta / 2,
        longitudeDelta: DEFAULT_REGION.longitudeDelta / 2,
      }),
      expect.any(Number),
    );

    // Art arda basış birikir: yarı -> çeyrek -> yarı -> orijinal.
    await fireEvent.press(button(tr.map.controls.zoomIn));
    await fireEvent.press(button(tr.map.controls.zoomOut));
    await fireEvent.press(button(tr.map.controls.zoomOut));
    expect(mapMock.animateToRegion).toHaveBeenLastCalledWith(
      expect.objectContaining({ latitudeDelta: DEFAULT_REGION.latitudeDelta }),
      expect.any(Number),
    );
  });

  it('zoom sınırlarını aşmaz', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    for (let i = 0; i < 30; i++) await fireEvent.press(button(tr.map.controls.zoomIn));

    const last = mapMock.animateToRegion.mock.lastCall?.[0];
    expect(last.latitudeDelta).toBeGreaterThan(0);
    expect(last.latitudeDelta).toBeLessThan(0.001);
  });

  it('izin varken konumuma git, kullanıcı konumuna gider', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() =>
      expect(StyleSheet.flatten(button(tr.map.controls.locate).props.style).borderStyle).not.toBe(
        'dashed',
      ),
    );

    // Harita hazır olmadan animasyon bekler; gerçek haritada onMapReady düğmeden önce gelir.
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    await fireEvent.press(button(tr.map.controls.locate));

    await waitFor(() =>
      expect(mapMock.animateToRegion).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: 10, longitude: 20 }),
        expect.any(Number),
      ),
    );
  });

  it('izin yokken düğme görünür kalır, durumu bildirir; basınca konum istenmez ve mesaj yeniden gelir', async () => {
    getPermission.mockResolvedValue(response(false));
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await screen.findByText(tr.map.location.denied);

    const locate = button(tr.map.controls.locate);
    // disabled bildirilmez (ekran okuyucu pasif sanmasın); durum ipucu ve kesikli kenarla verilir.
    expect(locate.props.accessibilityState?.disabled).toBeFalsy();
    expect(locate.props.accessibilityHint).toBe(tr.map.controls.locateUnavailableHint);
    expect(StyleSheet.flatten(locate.props.style).borderStyle).toBe('dashed');

    await fireEvent.press(locate);

    expect(getPosition).not.toHaveBeenCalled();
    expect(mapMock.animateToRegion).not.toHaveBeenCalled();
    expect(screen.getByText(tr.map.location.denied)).toBeTruthy();
  });

  it('konum alınamazsa hata metni görünür', async () => {
    getPosition.mockRejectedValueOnce(new Error('x'));
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() =>
      expect(StyleSheet.flatten(button(tr.map.controls.locate).props.style).borderStyle).not.toBe(
        'dashed',
      ),
    );

    await fireEvent.press(button(tr.map.controls.locate));

    expect(await screen.findByText(tr.map.location.error)).toBeTruthy();
  });

  it('zoom out üst sınırı aşmaz', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    for (let i = 0; i < 30; i++) await fireEvent.press(button(tr.map.controls.zoomOut));

    expect(mapMock.animateToRegion.mock.lastCall?.[0].latitudeDelta).toBeLessThanOrEqual(90);
  });

  it('animasyon sürerken gelen onRegionChangeComplete hedefi ezmez; sonra gelen kullanıcı hareketi geçerlidir', async () => {
    jest.useFakeTimers();
    try {
      await render(<HomeScreen />, { wrapper: createWrapper() });
      const d = DEFAULT_REGION.latitudeDelta;
      const fire = (r: object) =>
        screen.getByTestId('mock-map-view').props.onRegionChangeComplete(r);
      await act(async () => {
        screen.getByTestId('mock-map-view').props.onMapReady();
      });

      await fireEvent.press(button(tr.map.controls.zoomIn));
      // Eski bölgeyle gelen (iptal edilen/ara animasyon) olay yok sayılır.
      fire({ ...DEFAULT_REGION });
      await fireEvent.press(button(tr.map.controls.zoomIn));
      expect(mapMock.animateToRegion.mock.lastCall?.[0].latitudeDelta).toBeCloseTo(d / 4);

      // Animasyon bittikten sonra kullanıcının kaydırması hedef olur.
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      fire({ latitude: 5, longitude: 6, latitudeDelta: 0.1, longitudeDelta: 0.1 });
      await fireEvent.press(button(tr.map.controls.zoomIn));
      expect(mapMock.animateToRegion.mock.lastCall?.[0]).toEqual(
        expect.objectContaining({ latitude: 5, longitude: 6, latitudeDelta: 0.05 }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('hareketi azalt açıksa animasyon süresi 0, değilse 250', async () => {
    const spy = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { unmount } = await render(<HomeScreen />, { wrapper: createWrapper() });
    await act(async () => {});
    await fireEvent.press(button(tr.map.controls.zoomIn));
    expect(mapMock.animateToRegion.mock.lastCall?.[1]).toBe(0);
    await unmount();

    spy.mockResolvedValue(false);
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await act(async () => {});
    await fireEvent.press(button(tr.map.controls.zoomIn));
    expect(mapMock.animateToRegion.mock.lastCall?.[1]).toBe(250);
  });

  describe('izinsiz konuma git geri bildirimi', () => {
    const noticeBorder = () =>
      StyleSheet.flatten(screen.getByTestId('location-notice').props.style).borderWidth;

    it('iOS: kart vurgulanır (süre sonunda söner), duyuru bir kez okunur', async () => {
      jest.useFakeTimers();
      jest.replaceProperty(Platform, 'OS', 'ios');
      const announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {});
      announce.mockClear();
      try {
        getPermission.mockResolvedValue(response(false));
        await render(<HomeScreen />, { wrapper: createWrapper() });
        await screen.findByText(tr.map.location.denied);
        expect(locationAnnounces(announce)).toHaveLength(0); // duyuru gecikmeli
        await act(async () => {
          jest.advanceTimersByTime(ANNOUNCE_DELAY_MS);
        });
        expect(locationAnnounces(announce)).toHaveLength(1);
        expect(noticeBorder()).toBe(2);

        await fireEvent.press(button(tr.map.controls.locate));

        expect(noticeBorder()).toBe(4);
        await act(async () => {
          jest.advanceTimersByTime(ANNOUNCE_DELAY_MS);
        });
        expect(locationAnnounces(announce)).toHaveLength(2); // basış başına tek duyuru
        await act(async () => {
          jest.advanceTimersByTime(2000);
        });
        expect(noticeBorder()).toBe(2);
      } finally {
        jest.useRealTimers();
        jest.restoreAllMocks();
      }
    });

    it('Android: kart yeniden bağlanır (canlı bölge), announce kullanılmaz', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      announce.mockClear();
      getPermission.mockResolvedValue(response(false));
      await render(<HomeScreen />, { wrapper: createWrapper() });
      const first = await screen.findByTestId('location-notice');

      await fireEvent.press(button(tr.map.controls.locate));

      expect(screen.getByTestId('location-notice')).not.toBe(first);
      expect(announce).not.toHaveBeenCalled();
      jest.restoreAllMocks();
    });

    it('izin sorgusu sürerken basılırsa "bekleniyor" mesajı durum değişene kadar kalır', async () => {
      jest.useFakeTimers();
      try {
        getPermission.mockReturnValue(new Promise(() => {}));
        await render(<HomeScreen />, { wrapper: createWrapper() });
        expect(screen.queryByText(tr.map.location.pending)).toBeNull();

        await fireEvent.press(button(tr.map.controls.locate));

        expect(screen.getByText(tr.map.location.pending)).toBeTruthy();
        expect(getPosition).not.toHaveBeenCalled();
        await act(async () => {
          jest.advanceTimersByTime(60000);
        });
        expect(screen.getByText(tr.map.location.pending)).toBeTruthy();
      } finally {
        jest.useRealTimers();
      }
    });
  });
});

describe('yan yana denetimlerde sığdırma boşluğu', () => {
  const routeLine = {
    coordinates: [DEFAULT_REGION, { latitude: 41, longitude: 39.8 }],
    startLabel: 'a',
    endLabel: 'b',
  };
  const controls = (
    <MapControls onZoomIn={jest.fn()} onZoomOut={jest.fn()} onLocate={jest.fn()} locateAvailable />
  );
  const map = (controlsInRow: boolean) => (
    <SumruMap
      accessibilityLabel="h"
      routeLine={routeLine}
      atScreenBottom={false}
      controlsInRow={controlsInRow}
    >
      {controls}
    </SumruMap>
  );
  const layout = (testID: string, value: object) =>
    fireEvent(screen.getByTestId(testID), 'layout', { nativeEvent: { layout: value } });
  const lastPadding = () => mapMock.fitToCoordinates.mock.calls.at(-1)![1].edgePadding;
  const ready = async () => {
    await fireEvent(screen.getByTestId('map-label').parent!, 'layout', {
      nativeEvent: { layout: { width: 375, height: 160 } },
    });
    await act(async () => screen.getByTestId('mock-map-view').props.onMapReady());
  };

  it.each([
    ['önce alt alan', ['map-bottom-area', 'map-info-area']],
    ['önce atıf', ['map-info-area', 'map-bottom-area']],
  ])('375x160: rota sıranın solunda, altta yalnızca atıf (%s)', async (_name, order) => {
    const view = await render(map(false));
    await ready();
    await layout('map-bottom-area', { height: 202 });
    await layout('map-info-area', { y: 168 });

    await view.rerender(map(true));
    const values: Record<string, object> = {
      'map-bottom-area': { height: 90 },
      'map-info-area': { y: 56 },
    };
    for (const id of order) await layout(id, values[id]);

    const padding = lastPadding();
    // İşaretçinin yarısı (14) düğme sırasının sol kenarına (375 - 8 - 160 = 207) taşmaz.
    expect(375 - padding.right + 14).toBeLessThanOrEqual(207);
    expect(padding.top).toBeGreaterThanOrEqual(18);
    expect(padding.left).toBeGreaterThanOrEqual(18);
    expect(padding.bottom).toBe(34 + 18);
  });

  it('dikey düzende boşluk değişmez: sağda denetim payı, altta taban + atıf', async () => {
    await render(map(false));
    await ready();
    await layout('map-bottom-area', { height: 202 });
    await layout('map-info-area', { y: 168 });

    // Taban 19; dikey toplam (19 + 53) yarı sınırının altında.
    expect(lastPadding()).toEqual({ top: 19, left: 19, right: 19 + 48, bottom: 19 + 34 });
  });

  it('kullanıcı haritayı devraldıysa düzen değişimi kamerayı geri çekmez', async () => {
    const view = await render(map(false));
    await ready();
    await act(async () =>
      screen.getByTestId('mock-map-view').props.onRegionChangeStart?.({}, { isGesture: true }),
    );
    mapMock.fitToCoordinates.mockClear();

    await view.rerender(map(true));
    await layout('map-bottom-area', { height: 90 });

    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
  });
});
