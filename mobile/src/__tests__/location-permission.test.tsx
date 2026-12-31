import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { AccessibilityInfo, BackHandler, Linking, Platform, StyleSheet } from 'react-native';

import HomeScreen from '@/app/index';
import LocationPermissionScreen from '@/app/location-permission';
import tr from '@/i18n/locales/tr.json';
import {
  clearLocationPromptSeen,
  hasSeenLocationPrompt,
  markLocationPromptSeen,
} from '@/location/prompt-storage';
import { fetchPointsInBbox } from '@/points/api';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { createWrapper } from '@/test/query-wrapper';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    canGoBack: () => mockCanGoBack,
  }),
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));

jest.mock('@/points/api', () => ({
  fetchPointsInBbox: jest.fn(),
}));

const getPermission = jest.mocked(Location.getForegroundPermissionsAsync);
const requestPermission = jest.mocked(Location.requestForegroundPermissionsAsync);
const servicesEnabled = jest.mocked(Location.hasServicesEnabledAsync);
const fetchPoints = jest.mocked(fetchPointsInBbox);

const perm = (status: string, granted: boolean, canAskAgain = true) =>
  ({ status, granted, canAskAgain }) as Location.LocationPermissionResponse;

beforeEach(async () => {
  await clearLocationPromptSeen();
  mockPush.mockClear();
  mockBack.mockClear();
  mockReplace.mockClear();
  mockCanGoBack = true;
  getPermission.mockReset();
  requestPermission.mockReset();
  servicesEnabled.mockReset();
  servicesEnabled.mockResolvedValue(true);
  fetchPoints.mockReset();
  fetchPoints.mockResolvedValue([...SAMPLE_POINT_ROWS]);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('LocationPermissionScreen (F3)', () => {
  it('başlık, açıklama, gizlilik metni ve 52 pt düğmeleri erişilebilirlik etiketleriyle gösterir', async () => {
    await render(<LocationPermissionScreen />);

    const header = screen.getByRole('header');
    expect(header).toBeTruthy();
    expect(screen.getByText(tr.location.prePrompt.title)).toBe(header);
    expect(screen.getByText(tr.location.prePrompt.purpose)).toBeTruthy();
    expect(screen.getByText(tr.location.prePrompt.privacy)).toBeTruthy();
    expect(screen.getByText(tr.location.prePrompt.fallback)).toBeTruthy();

    const grantBtn = screen.getByTestId('location-preprompt-grant');
    const skipBtn = screen.getByTestId('location-preprompt-skip');
    expect(StyleSheet.flatten(grantBtn.props.style).minHeight).toBeGreaterThanOrEqual(52);
    expect(StyleSheet.flatten(skipBtn.props.style).minHeight).toBeGreaterThanOrEqual(52);
    expect(screen.getByText(tr.location.prePrompt.title).props.maxFontSizeMultiplier).toBe(2);
    expect(screen.getByText(tr.location.prePrompt.privacy).props.maxFontSizeMultiplier).toBe(2);
  });

  it('"Konum iznini ver" izin penceresini açar, görüldü kaydeder ve önceki ekrana döner', async () => {
    requestPermission.mockResolvedValue(perm('granted', true));
    await render(<LocationPermissionScreen />);

    await fireEvent.press(screen.getByTestId('location-preprompt-grant'));

    await waitFor(() => expect(requestPermission).toHaveBeenCalledTimes(1));
    expect(await hasSeenLocationPrompt()).toBe(true);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('kullanıcı sistem penceresinde reddederse de haritaya döner', async () => {
    requestPermission.mockResolvedValue(perm('denied', false, false));
    mockCanGoBack = false;
    await render(<LocationPermissionScreen />);

    await fireEvent.press(screen.getByTestId('location-preprompt-grant'));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(await hasSeenLocationPrompt()).toBe(true);
  });

  it('"Şimdi değil" sistem penceresini açmaz, görüldü kaydeder ve haritaya döner', async () => {
    await render(<LocationPermissionScreen />);

    await fireEvent.press(screen.getByTestId('location-preprompt-skip'));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(await hasSeenLocationPrompt()).toBe(true);
  });

  it('Android geri tuşu "Şimdi değil" gibi davranır', async () => {
    let handler: (() => boolean) | undefined;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((
      _event: string,
      cb: () => boolean,
    ) => {
      handler = cb;
      return { remove: jest.fn() };
    }) as never);

    await render(<LocationPermissionScreen />);
    let handled = false;
    await act(async () => {
      handled = handler?.() ?? false;
    });

    expect(handled).toBe(true);
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(requestPermission).not.toHaveBeenCalled();
  });
});

describe('LocationPermissionScreen sonuç durumları', () => {
  it('yükleme sırasında düğme etiketi değişmez, yalnızca busy olur', async () => {
    requestPermission.mockReturnValue(new Promise(() => {}));
    await render(<LocationPermissionScreen />);

    await fireEvent.press(screen.getByTestId('location-preprompt-grant'));

    const btn = screen.getByTestId('location-preprompt-grant');
    expect(btn.props.accessibilityLabel).toBe(tr.location.prePrompt.grant);
    expect(btn.props.accessibilityState).toMatchObject({ busy: true });
  });

  it('konum servisi kapalıysa ekran kapanmaz, açıklama gösterir', async () => {
    requestPermission.mockResolvedValue(perm('granted', true));
    servicesEnabled.mockResolvedValue(false);
    await render(<LocationPermissionScreen />);

    await fireEvent.press(screen.getByTestId('location-preprompt-grant'));

    const problem = await screen.findByTestId('location-preprompt-problem');
    expect(problem.props.children).toBe(
      `${tr.common.status.warning} ${tr.location.prePrompt.servicesDisabled}`,
    );
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(await hasSeenLocationPrompt()).toBe(true);
  });

  it('izin isteği hata verirse ekran kapanmaz, hata açıklaması gösterir', async () => {
    requestPermission.mockRejectedValue(new Error('x'));
    await render(<LocationPermissionScreen />);

    await fireEvent.press(screen.getByTestId('location-preprompt-grant'));

    const problem = await screen.findByTestId('location-preprompt-problem');
    expect(problem.props.children).toBe(`${tr.common.status.error} ${tr.location.prePrompt.error}`);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('Android: sorun metni assertive canlı bölgedir', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    requestPermission.mockRejectedValue(new Error('x'));
    await render(<LocationPermissionScreen />);
    await fireEvent.press(screen.getByTestId('location-preprompt-grant'));
    const problem = await screen.findByTestId('location-preprompt-problem');
    expect(problem.props.accessibilityLiveRegion).toBe('assertive');
  });

  it('iOS erişilebilirlik kaçışı "Şimdi değil" ile aynı işi yapar', async () => {
    await render(<LocationPermissionScreen />);
    const root = screen.getByTestId('location-preprompt-root');
    await act(async () => {
      root.props.onAccessibilityEscape();
    });

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(await hasSeenLocationPrompt()).toBe(true);
  });
});

describe('HomeScreen konum izni akışı (F3 + A2)', () => {
  it('izin undetermined ve F3 henüz görülmemişse sistem penceresi yerine /location-permission açar', async () => {
    getPermission.mockResolvedValue(perm('undetermined', false, true));

    await render(<HomeScreen />, { wrapper: createWrapper() });

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/location-permission'));
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('F3 daha önce kapatılmışsa otomatik açılmaz; şeritte "Konum iznini ver" düğmesi görünür', async () => {
    await markLocationPromptSeen();
    getPermission.mockResolvedValue(perm('undetermined', false, true));

    await render(<HomeScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.map.location.undetermined)).toBeTruthy();
    expect(screen.queryByText(tr.map.location.denied)).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();

    const grantBtn = screen.getByTestId('location-grant-permission');
    expect(StyleSheet.flatten(grantBtn.props.style).minHeight).toBeGreaterThanOrEqual(44);
    await fireEvent.press(grantBtn);
    expect(mockPush).toHaveBeenCalledWith('/location-permission');
  });

  it('daha önce reddedilmişse A2 uyarı şeridi ve "Ayarları aç" düğmesi görünür, harita çalışır', async () => {
    const openSettingsSpy = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    openSettingsSpy.mockClear();
    getPermission.mockResolvedValue(perm('denied', false, false));

    await render(<HomeScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.map.location.denied)).toBeTruthy();
    const settingsBtn = screen.getByTestId('location-open-settings');
    expect(settingsBtn.props.accessibilityLabel).toBe(tr.map.location.openSettings);
    expect(StyleSheet.flatten(settingsBtn.props.style).minHeight).toBeGreaterThanOrEqual(44);
    expect(screen.getByTestId('mock-map-view').props.showsUserLocation).toBe(false);
    expect(screen.getAllByTestId('mock-marker').length).toBeGreaterThan(0);

    await fireEvent.press(settingsBtn);
    expect(openSettingsSpy).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalledWith('/location-permission');
  });

  it('konum servisi kapalıyken "Ayarları aç" düğmesi cihaz ayarlarını açar', async () => {
    const openSettingsSpy = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    openSettingsSpy.mockClear();
    getPermission.mockResolvedValue(perm('granted', true));
    servicesEnabled.mockResolvedValue(false);

    await render(<HomeScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.map.location.servicesDisabled)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('location-open-settings'));
    expect(openSettingsSpy).toHaveBeenCalledTimes(1);
  });
  it('undetermined iken F3 yönlendirmesi sürerken şerit ve duyuru yoktur; F3 sonrası "henüz verilmedi" metni gelir', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    getPermission.mockResolvedValue(perm('undetermined', false, true));

    await render(<HomeScreen />, { wrapper: createWrapper() });

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/location-permission'));
    expect(screen.queryByTestId('location-notice')).toBeNull();
    expect(screen.queryByText(tr.map.location.denied)).toBeNull();
    expect(announce).not.toHaveBeenCalledWith(expect.stringContaining('Konum izni'));

    await act(async () => {
      await markLocationPromptSeen();
    });
    expect(await screen.findByText(tr.map.location.undetermined)).toBeTruthy();
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith(
        `${tr.common.status.warning} ${tr.map.location.undetermined}`,
      ),
    );
    expect(announce).not.toHaveBeenCalledWith(expect.stringContaining(tr.map.location.denied));
  });

  it('F3 yalnızca bir kez gösterilir (yeniden render ve durum değişiminde tekrar açılmaz)', async () => {
    getPermission.mockResolvedValue(perm('undetermined', false, true));
    const view = await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));

    await act(async () => {
      await markLocationPromptSeen();
    });
    await view.rerender(<HomeScreen />);

    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('şerit üst alanda, düğmelerden önce gelir (okuma sırası: kartlar sonra düğmeler)', async () => {
    getPermission.mockResolvedValue(perm('denied', false, false));
    await render(<HomeScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('location-notice');
    const scroll = within(screen.getByTestId('home-scroll'));
    expect(scroll.getByTestId('location-notice')).toBeTruthy();
    expect(scroll.getByTestId('open-points-list')).toBeTruthy();
    const ids = screen
      .getAllByTestId(/^(location-notice|open-points-list)$/)
      .map((n) => n.props.testID);
    expect(ids).toEqual(['location-notice', 'open-points-list']);
  });

  it('şerit etiketi türü söyler (Uyarı:)', async () => {
    getPermission.mockResolvedValue(perm('denied', false, false));
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('location-notice');
    expect(
      screen.getByLabelText(`${tr.common.status.warning} ${tr.map.location.denied}`),
    ).toBeTruthy();
  });

  it('izin verildi: şerit yok, konum gösterilir', async () => {
    getPermission.mockResolvedValue(perm('granted', true));
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() =>
      expect(screen.getByTestId('mock-map-view').props.showsUserLocation).toBe(true),
    );
    expect(screen.queryByTestId('location-notice')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('konum alınamazsa (hata) şerit "Hata:" önekiyle çıkar ve "Ayarları aç" yoktur', async () => {
    getPermission.mockRejectedValue(new Error('x'));
    await render(<HomeScreen />, { wrapper: createWrapper() });
    expect(await screen.findByText(tr.map.location.error)).toBeTruthy();
    expect(
      screen.getByLabelText(`${tr.common.status.error} ${tr.map.location.error}`),
    ).toBeTruthy();
    expect(screen.queryByTestId('location-open-settings')).toBeNull();
  });
});
