import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import React, { StrictMode, type ReactNode } from 'react';
import { AppState, Linking } from 'react-native';

import {
  openAppSettings,
  requestForegroundLocationPermission,
  useForegroundLocationStatus,
} from '@/location/useForegroundLocationStatus';

// Not: expo-location, AppState ve Linking taklittir; testler hook'un doğru çağrıları yaptığını ve
// durum eşlemesini sınar. Gerçek izin penceresi ve ayarlardan dönüş cihazda doğrulanmadı.

const getPermission = jest.mocked(Location.getForegroundPermissionsAsync);
const requestPermission = jest.mocked(Location.requestForegroundPermissionsAsync);
const servicesEnabled = jest.mocked(Location.hasServicesEnabledAsync);

function permission(status: string, granted: boolean, canAskAgain = true) {
  return { status, granted, canAskAgain } as Location.LocationPermissionResponse;
}

let appStateHandler: ((state: string) => void) | undefined;
const removeListener = jest.fn();

beforeEach(() => {
  jest.restoreAllMocks();
  jest.resetAllMocks();
  servicesEnabled.mockResolvedValue(true);
  appStateHandler = undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    _type: string,
    handler: (state: string) => void,
  ) => {
    appStateHandler = handler;
    return { remove: removeListener };
  }) as never);
});

const strict = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;

describe('useForegroundLocationStatus', () => {
  it('izin hiç sorulmamışsa kendiliğinden sistem penceresi açmaz, undetermined döner (StrictMode tek kontrol)', async () => {
    getPermission.mockResolvedValue(permission('undetermined', false, true));

    const { result } = await renderHook(() => useForegroundLocationStatus(), { wrapper: strict });

    await waitFor(() => expect(result.current).toBe('undetermined'));
    expect(getPermission).toHaveBeenCalledTimes(1);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it.each([
    ['granted', true, true, 'granted'],
    ['denied', false, true, 'denied'],
    ['denied', false, false, 'denied'],
    ['undetermined', false, false, 'denied'],
  ] as const)(
    'durum %s (granted=%s, canAskAgain=%s) iken %s döner ve izin istemez',
    async (status, granted, can, expected) => {
      getPermission.mockResolvedValue(permission(status, granted, can));

      const { result } = await renderHook(() => useForegroundLocationStatus());

      await waitFor(() => expect(result.current).toBe(expected));
      expect(requestPermission).not.toHaveBeenCalled();
    },
  );

  it('konum servisi kapalıyken servicesDisabled, hata durumunda error döner (ayrı sonuçlar)', async () => {
    getPermission.mockResolvedValue(permission('granted', true));
    servicesEnabled.mockResolvedValue(false);
    const first = await renderHook(() => useForegroundLocationStatus());
    await waitFor(() => expect(first.result.current).toBe('servicesDisabled'));

    getPermission.mockRejectedValue(new Error('hata'));
    const second = await renderHook(() => useForegroundLocationStatus());
    await waitFor(() => expect(second.result.current).toBe('error'));
  });

  it('requestForegroundLocationPermission çağrılınca dinleyen hook anında güncellenir', async () => {
    getPermission.mockResolvedValue(permission('undetermined', false, true));
    requestPermission.mockResolvedValue(permission('granted', true));

    const { result } = await renderHook(() => useForegroundLocationStatus());
    await waitFor(() => expect(result.current).toBe('undetermined'));

    let next: string | undefined;
    await act(async () => {
      next = await requestForegroundLocationPermission();
    });

    expect(next).toBe('granted');
    expect(result.current).toBe('granted');
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it('uygulama tekrar aktif olunca durumu yeniden kontrol eder', async () => {
    getPermission.mockResolvedValue(permission('denied', false, false));
    const { result } = await renderHook(() => useForegroundLocationStatus());
    await waitFor(() => expect(result.current).toBe('denied'));

    getPermission.mockResolvedValue(permission('granted', true));
    await act(async () => {
      appStateHandler?.('background');
    });
    expect(result.current).toBe('denied');
    await act(async () => {
      appStateHandler?.('active');
    });

    await waitFor(() => expect(result.current).toBe('granted'));
  });

  it('unmount sonrası bekleyen sonuç durumu değiştirmez ve dinleyici kaldırılır', async () => {
    const setterCalls: unknown[] = [];
    const realUseState = React.useState;
    jest.spyOn(React, 'useState').mockImplementation(((initial: unknown) => {
      const [value, setter] = realUseState(initial);
      const spied = (next: unknown) => {
        setterCalls.push(next);
        (setter as (v: unknown) => void)(next);
      };
      return [value, spied];
    }) as never);

    let resolve: (p: Location.LocationPermissionResponse) => void = () => {};
    getPermission.mockReturnValue(new Promise((r) => (resolve = r)));

    const { unmount } = await renderHook(() => useForegroundLocationStatus());
    await unmount();
    await act(async () => {
      resolve(permission('granted', true));
    });

    expect(setterCalls).not.toContain('granted');
    expect(removeListener).toHaveBeenCalledTimes(1);
  });

  it('kontrol sürerken AppState active gelirse toplam getPermission sayısı 1 kalır', async () => {
    let resolveCheck: (p: Location.LocationPermissionResponse) => void = () => {};
    getPermission.mockReturnValue(new Promise((r) => (resolveCheck = r)));

    const { result } = await renderHook(() => useForegroundLocationStatus());
    await waitFor(() => expect(getPermission).toHaveBeenCalledTimes(1));

    await act(async () => {
      appStateHandler?.('active');
    });
    expect(getPermission).toHaveBeenCalledTimes(1);
    expect(result.current).toBe('pending');

    await act(async () => {
      resolveCheck(permission('granted', true));
    });
    await waitFor(() => expect(result.current).toBe('granted'));
    expect(getPermission).toHaveBeenCalledTimes(1);
  });
});

describe('openAppSettings', () => {
  it('Linking.openSettings çağırır ve hata durumunda false döner', async () => {
    const spy = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    expect(await openAppSettings()).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);

    spy.mockRejectedValueOnce(new Error('açılamadı'));
    expect(await openAppSettings()).toBe(false);
  });
});
