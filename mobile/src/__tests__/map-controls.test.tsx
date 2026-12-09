import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { StyleSheet } from 'react-native';

import HomeScreen from '@/app/index';
import { DEFAULT_REGION } from '@/config/default-region';
import tr from '@/i18n/locales/tr.json';
import { mapMock } from '@/test/map-mock';

// Not: harita ve expo-location taklittir; düğmelerin cihazda konumu ve ekran okuyucu
// davranışı doğrulanmadı.

const getPermission = jest.mocked(Location.getForegroundPermissionsAsync);
const getPosition = jest.mocked(Location.getCurrentPositionAsync);
const response = (granted: boolean) =>
  ({
    granted,
    status: granted ? 'granted' : 'denied',
    canAskAgain: false,
  }) as Location.LocationPermissionResponse;

const button = (name: string) => screen.getByRole('button', { name });

describe('harita düğmeleri', () => {
  beforeEach(() => {
    getPermission.mockResolvedValue(response(true));
    getPosition.mockClear();
  });

  it('üç düğme: etiket, rol ve 48x48 boyut', async () => {
    await render(<HomeScreen />);

    for (const name of [tr.map.controls.zoomIn, tr.map.controls.zoomOut, tr.map.controls.locate]) {
      const style = StyleSheet.flatten(button(name).props.style);
      expect(style.width).toBe(48);
      expect(style.height).toBe(48);
    }
  });

  it('yakınlaştır/uzaklaştır görünür alanı yarıya/ikiye katlar', async () => {
    await render(<HomeScreen />);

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
    await render(<HomeScreen />);

    for (let i = 0; i < 30; i++) await fireEvent.press(button(tr.map.controls.zoomIn));

    const last = mapMock.animateToRegion.mock.lastCall?.[0];
    expect(last.latitudeDelta).toBeGreaterThan(0);
    expect(last.latitudeDelta).toBeLessThan(0.001);
  });

  it('izin varken konumuma git, kullanıcı konumuna gider', async () => {
    await render(<HomeScreen />);
    await waitFor(() =>
      expect(button(tr.map.controls.locate).props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: false }),
      ),
    );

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
    await render(<HomeScreen />);
    await screen.findByText(tr.map.location.denied);

    const locate = button(tr.map.controls.locate);
    expect(locate.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    expect(locate.props.accessibilityHint).toBe(tr.map.controls.locateUnavailableHint);
    expect(StyleSheet.flatten(locate.props.style).borderStyle).toBe('dashed');

    await fireEvent.press(locate);

    expect(getPosition).not.toHaveBeenCalled();
    expect(mapMock.animateToRegion).not.toHaveBeenCalled();
    expect(screen.getByText(tr.map.location.denied)).toBeTruthy();
  });

  it('konum alınamazsa hata metni görünür', async () => {
    getPosition.mockRejectedValueOnce(new Error('x'));
    await render(<HomeScreen />);
    await waitFor(() =>
      expect(button(tr.map.controls.locate).props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: false }),
      ),
    );

    await fireEvent.press(button(tr.map.controls.locate));

    expect(await screen.findByText(tr.map.location.error)).toBeTruthy();
  });
});
