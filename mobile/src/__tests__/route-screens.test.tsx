import { useEffect as mockUseEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  AccessibilityInfo,
  Dimensions,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
} from 'react-native';

import RouteDestinationScreen from '@/app/route/destination';
import RouteResultScreen from '@/app/route/result';
import RouteStartScreen from '@/app/route/start';
import RouteStepsScreen from '@/app/route/steps';
import tr from '@/i18n/locales/tr.json';
import { colors } from '@/theme/tokens';
import { mapMock } from '@/test/map-mock';
import { createWrapper } from '@/test/query-wrapper';
import { PROFILE_KEY } from '@/profile/storage';
import { calculateRoute } from '@/route/api';
import { createQueryClient } from '@/lib/query-client';
import { ProfileProvider } from '@/profile/ProfileProvider';
import { RouteApiError } from '@/route/errors';
import { focusNode } from '@/a11y/focus';
import { fetchPlaces } from '@/route/places';
import { BUILDING_INFO_CODES } from '@/config/building-info';
import alreadyFixture from '@/route/fixtures/route-already-at-destination.json';
import routeErrors from '@/route/fixtures/route-errors.json';
import places from '@/route/fixtures/places.json';
import stairsFixture from '@/route/fixtures/route-standard-stairs.json';

import type { RouteResponse } from '@/route/types';

const HIDDEN_ICONS = { includeHiddenElements: true };

// Not: router, harita, konum ve AccessibilityInfo taklittir. Testler "doğru çağrı/prop/etiket"i
// sınar; ekran okuyucunun gerçekte ne okuduğu ve okuma sırası cihazda doğrulanmadı.

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
let mockCanGoBack = true;
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    dismissTo: mockDismissTo,
    canGoBack: () => mockCanGoBack,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => mockUseEffect(cb, [cb]),
}));
let mockDelay: Promise<void> = Promise.resolve();
jest.mock('@/route/delay', () => ({ fixtureDelay: () => mockDelay, FIXTURE_DELAY_MS: 600 }));
jest.mock('@/route/api', () => {
  const actual = jest.requireActual<typeof import('@/route/api')>('@/route/api');
  return {
    ...actual,
    calculateRoute: jest.fn(actual.calculateRoute),
    calculateRouteBetweenBuildings: jest.fn(actual.calculateRouteBetweenBuildings),
  };
});

jest.mock('@/a11y/focus', () => {
  const actual = jest.requireActual<typeof import('@/a11y/focus')>('@/a11y/focus');
  return { ...actual, focusNode: jest.fn(actual.focusNode) };
});
jest.mock('@/route/places', () => {
  const actual = jest.requireActual<typeof import('@/route/places')>('@/route/places');
  return { ...actual, fetchPlaces: jest.fn(actual.fetchPlaces) };
});
const actualFetchPlaces =
  jest.requireActual<typeof import('@/route/places')>('@/route/places').fetchPlaces;
const placesMock = jest.mocked(fetchPlaces);

const calc = jest.mocked(calculateRoute);
const actualCalc = jest.requireActual<typeof import('@/route/api')>('@/route/api').calculateRoute;
const getPermission = jest.mocked(Location.getForegroundPermissionsAsync);
const getPosition = jest.mocked(Location.getCurrentPositionAsync);

const focus = places.buildings.find((b) => places.destinationBuildingIds.includes(b.id))!;
const focusEntrance = places.entrances.find((e) => e.building_id === focus.id && e.is_main)!;
const rekEntrance = places.entrances.find((e) => e.label.startsWith('Rektörlük Erişilebilir'))!;

const DEST = {
  dLat: String(focusEntrance.lat),
  dLng: String(focusEntrance.lng),
  dName: focus.name,
  dKind: 'building',
};
const START_PLACE = {
  sLat: String(rekEntrance.lat),
  sLng: String(rekEntrance.lng),
  sName: rekEntrance.label,
  sKind: 'entrance',
};

let announce: jest.SpyInstance;

beforeEach(() => {
  delete process.env.EXPO_PUBLIC_DATA_SOURCE; // fixture
  mockDelay = Promise.resolve();
  mockParams = {};
  mockPush.mockClear();
  mockReplace.mockClear();
  mockBack.mockClear();
  mockDismissTo.mockClear();
  mockCanGoBack = true;
  calc.mockReset();
  calc.mockImplementation(actualCalc);
  placesMock.mockReset();
  placesMock.mockImplementation(actualFetchPlaces);
  getPermission.mockResolvedValue({ granted: true, status: 'granted', canAskAgain: true } as never);
  getPosition.mockResolvedValue({ coords: { latitude: 40.995, longitude: 39.772 } } as never);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('hedef seçimi (C1)', () => {
  it('fixture hedefleri listelenir; profil satırı, fixture şeridi ve arama alanı etiketli', async () => {
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(focus.name)).toBeTruthy();
    expect(screen.getByText(tr.route.destination.sectionBuildings)).toBeTruthy();
    expect(screen.getByText(tr.route.fixtureBanner)).toBeTruthy();
    expect(screen.getByTestId('route-profile-name').props.children).toBe('Profil: Hareket kısıtlı');
    const search = screen.getByTestId('destination-search');
    expect(search.props.accessibilityLabel).toBe(tr.route.destination.searchLabel);
    expect(search.props.accessibilityHint).toBe(tr.route.destination.searchHint);
  });

  it('büyük yazıda arama kutusu kesilmez: ölçek sınırı 2, yükseklik yazıyla büyür', async () => {
    await act(async () => setFontScale(2));
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });

    const input = screen.getByTestId('destination-search');
    const style = StyleSheet.flatten(input.props.style);
    expect(input.props.maxFontSizeMultiplier).toBe(2);
    expect(style.height).toBeUndefined();
    expect(style.maxHeight).toBeUndefined();
    expect(style.minHeight).toBeGreaterThanOrEqual(Math.ceil(16 * 2 * 1.3) + 16);
    // RN lineHeight'ı yazı ölçeğiyle kendisi büyütür; elle verilirse iki kez büyüyüp metni keser.
    expect(style.lineHeight).toBeUndefined();
    expect(style.paddingVertical).toBeGreaterThan(0);
    await act(async () => setFontScale(original.fontScale));
  });

  it('yalnızca odak bina hedef olur (diğer binalar yalnızca başlangıç adayı)', async () => {
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });

    await screen.findByText(focus.name);
    expect(screen.queryByText(/Kütüphane/)).toBeNull();
  });

  it('seçim hedef koordinatı, adı ve bina koduyla başlangıç seçimine gider', async () => {
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId(`destination-item-${focus.id}`));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/route/start',
      params: expect.objectContaining({
        dName: focus.name,
        dCode: focus.code,
        dKind: 'building',
        dLat: String(focusEntrance.lat),
        dLng: String(focusEntrance.lng),
      }),
    });
  });

  it('satır etiketi ad ve türü içerir; dokunma alanı yeterli', async () => {
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });

    const row = await screen.findByTestId(`destination-item-${focus.id}`);
    expect(row.props.accessibilityLabel).toBe(`${focus.name}, ${tr.route.kind.building}`);
    expect(row.props.accessibilityRole).toBe('button');
  });

  it('arama: eşleşen kısım kalın, sonuç sayısı görünür ve (iOS) duyurulur', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });
    await screen.findByText(focus.name);

    await fireEvent.changeText(screen.getByTestId('destination-search'), 'muhendis');

    await waitFor(() =>
      expect(screen.getByTestId('destination-count').props.children).toBe('1 sonuç'),
    );
    expect(screen.getByText('Mühendis').props.style).toEqual(
      expect.objectContaining({ fontWeight: '800' }),
    );
    await waitFor(() => expect(announce).toHaveBeenCalledWith('1 sonuç'));
  });

  it('sonuç yok: ne olduğu ve nasıl devam edileceği yazılır; "Aramayı temizle" listeyi geri getirir', async () => {
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });
    await screen.findByText(focus.name);

    await fireEvent.changeText(screen.getByTestId('destination-search'), 'zzzz');

    const empty = await screen.findByTestId('destination-empty');
    // İçerik zaten dolgulu: kutu ayrıca içeride durmaz.
    expect(StyleSheet.flatten(empty.props.style).margin).toBe(0);
    expect(empty).toBeTruthy();
    expect(screen.getByText(/zzzz/)).toBeTruthy();
    // O3: sonuç 0 iken sayaç yok; yalnızca "sonuç yok" mesajı duyurulur.
    expect(screen.getByTestId('destination-count').props.children).toBe('');
    expect(screen.queryByText('0 sonuç')).toBeNull();
    await fireEvent.press(screen.getByTestId('destination-empty-clear'));
    expect(await screen.findByText(focus.name)).toBeTruthy();
    expect(screen.getByTestId('destination-search').props.value).toBe('');
  });

  it('yükleniyor durumu görünür', async () => {
    mockDelay = new Promise(() => {});
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });
    expect(screen.getByText(tr.route.destination.loading)).toBeTruthy();
  });
});

describe('başlangıç seçimi (C2, C3)', () => {
  beforeEach(() => {
    mockParams = { ...DEST };
  });

  it('konum izni varsa "Bulunduğum yer" seçilebilir; seçince sonuç ekranına hedef + sHere gider', async () => {
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    const here = await screen.findByTestId('start-option-here');
    await waitFor(() => expect(here.props.accessibilityState.disabled).toBe(false));
    expect(here.props.accessibilityRole).toBe('radio');
    await fireEvent.press(here);
    expect(screen.getByTestId('start-option-here').props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByTestId('start-submit'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/route/result',
      params: expect.objectContaining({ sHere: '1', dName: focus.name }),
    });
  });

  it('listeden giriş seçilir; tek seçimli (diğeri işaretsiz); sonuca başlangıç koordinatı gider', async () => {
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    const card = await screen.findByTestId(`start-option-${rekEntrance.id}`);
    expect(card.props.accessibilityLabel).toBe(
      `${rekEntrance.label}, ${tr.route.kind.entranceAccessible}`,
    );
    await fireEvent.press(card);
    expect(
      screen.getByTestId(`start-option-${rekEntrance.id}`).props.accessibilityState.checked,
    ).toBe(true);
    const other = places.entrances.find((e) => e.id !== rekEntrance.id)!;
    expect(screen.getByTestId(`start-option-${other.id}`).props.accessibilityState.checked).toBe(
      false,
    );

    await fireEvent.press(screen.getByTestId('start-submit'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/route/result',
      params: expect.objectContaining({ sName: rekEntrance.label, sLat: String(rekEntrance.lat) }),
    });
  });

  it('seçim yokken "Rotayı göster" devre dışı ve nedeni yazılı; basış bir şey yapmaz', async () => {
    await render(<RouteStartScreen />, { wrapper: createWrapper() });
    await screen.findByTestId(`start-option-${rekEntrance.id}`);

    expect(screen.getByTestId('start-needs-selection')).toBeTruthy();
    expect(screen.getByTestId('start-submit').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('start-submit'));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('konum izni yok (C3): liste açık, "Bulunduğum yer" devre dışı ve nedeni yazılı', async () => {
    getPermission.mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    } as never);
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.start.hereDeniedReason)).toBeTruthy();
    const here = screen.getByTestId('start-option-here');
    expect(here.props.accessibilityState.disabled).toBe(true);
    // D8: "Kullanılamıyor" etikette yok (accessibilityState.disabled söyler), neden yazılı.
    expect(here.props.accessibilityLabel).not.toContain('Kullanılamıyor');
    expect(here.props.accessibilityLabel).toContain(tr.route.start.hereDeniedReason);
    await fireEvent.press(here);
    expect(screen.getByTestId('start-option-here').props.accessibilityState.checked).toBe(false);
    // Liste yine kullanılabilir.
    await fireEvent.press(await screen.findByTestId(`start-option-${rekEntrance.id}`));
    await fireEvent.press(screen.getByTestId('start-submit'));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('konum izni yokken uyarı şeridi ve "Ayarları aç" gösterilir; düğme uygulama ayarlarını açar', async () => {
    getPermission.mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    } as never);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    const banner = await screen.findByTestId('start-location-banner');
    expect(within(banner).getByText(tr.route.start.bannerDenied)).toBeTruthy();
    expect(
      screen.getByLabelText(`${tr.common.status.warning} ${tr.route.start.bannerDenied}`),
    ).toBeTruthy();
    const action = screen.getByTestId('start-open-settings');
    expect(action.props.accessibilityRole).toBe('button');
    expect(action.props.accessibilityLabel).toBe(tr.map.location.openSettings);
    expect(action.props.accessibilityHint).toBe(tr.map.location.openSettingsHint);
    await fireEvent.press(action);
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('izin henüz sorulmamışken şerit ve neden yazılıdır; "Bulunduğum yer" devre dışı', async () => {
    getPermission.mockResolvedValue({
      granted: false,
      status: 'undetermined',
      canAskAgain: true,
    } as never);
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.start.bannerUndetermined)).toBeTruthy();
    expect(screen.queryByTestId('start-open-settings')).toBeNull();
    const grant = screen.getByTestId('start-grant-permission');
    expect(grant.props.accessibilityRole).toBe('button');
    expect(grant.props.accessibilityLabel).toBe(tr.map.location.grantPermission);
    expect(grant.props.accessibilityHint).toBe(tr.map.location.grantPermissionHint);
    expect(screen.getByText(tr.route.start.hereUndeterminedReason)).toBeTruthy();
    expect(screen.getByTestId('start-option-here').props.accessibilityState.disabled).toBe(true);
  });

  it('izin sorulmamışken şerit düğmesi ayarlara değil F3 ekranına gider', async () => {
    getPermission.mockResolvedValue({
      granted: false,
      status: 'undetermined',
      canAskAgain: true,
    } as never);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    openSettings.mockClear();
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId('start-grant-permission'));
    expect(mockPush).toHaveBeenCalledWith('/location-permission');
    expect(openSettings).not.toHaveBeenCalled();
  });

  it('konum servisi kapalıyken servis metni gösterilir', async () => {
    jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValueOnce(false);
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.start.bannerServicesDisabled)).toBeTruthy();
    expect(screen.getByText(tr.route.start.hereServicesReason)).toBeTruthy();
    expect(screen.getByTestId('start-option-here').props.accessibilityState.disabled).toBe(true);
  });

  it('konum izni varken şerit yok', async () => {
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('start-option-here');
    expect(screen.queryByTestId('start-location-banner')).toBeNull();
    expect(screen.getByTestId('start-option-here').props.accessibilityState.disabled).toBeFalsy();
  });

  it('hedefle aynı konumdaki yer başlangıç listesinde yok', async () => {
    mockParams = {
      dLat: String(focusEntrance.lat),
      dLng: String(focusEntrance.lng),
      dName: 'Hedef',
    };
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    await screen.findByTestId(`start-option-${rekEntrance.id}`);
    expect(screen.queryByTestId(`start-option-${focusEntrance.id}`)).toBeNull();
  });

  it('hedef parametresi yoksa açıklayıcı durum ve hedef seçimine yol', async () => {
    mockParams = {};
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    expect(screen.getByText(tr.route.result.missing)).toBeTruthy();
    expect(screen.getByTestId('start-missing-action').props.accessibilityLabel).toBe(
      tr.route.result.chooseDestination,
    );
    await fireEvent.press(screen.getByTestId('start-missing-action'));
    expect(mockPush).toHaveBeenCalledWith('/route/destination');
  });
});

describe('rota sonucu (C4, C5, C7)', () => {
  beforeEach(() => {
    mockParams = { ...DEST, ...START_PLACE };
  });

  it('önce yükleniyor (görünür ve duyurulur), sonra özet; profil RPC katmanına gider', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    let release!: () => void;
    mockDelay = new Promise<void>((r) => (release = r));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(screen.getByText(tr.route.result.loading)).toBeTruthy();
    await waitFor(() => expect(announce).toHaveBeenCalledWith(tr.route.result.loading));
    await act(async () => release());
    expect(await screen.findByTestId('result-summary')).toBeTruthy();
    expect(calc).toHaveBeenCalledWith({
      start: { lat: rekEntrance.lat, lng: rekEntrance.lng, name: rekEntrance.label },
      end: { lat: focusEntrance.lat, lng: focusEntrance.lng, name: focus.name },
      profile: 'hareket_kisitli',
    });
  });

  it('özet: mesafe, süre, adım sayısı yazıyla; ekran okuyucuda kısaltmasız; ilk adım önizlemesi', async () => {
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    const summary = await screen.findByTestId('result-summary-text');
    expect(summary.props.children).toMatch(/^\d+ m · yaklaşık \d+ dakika · \d+ adım$/);
    expect(summary.props.accessibilityLabel).toMatch(
      /^Rota hazır: Toplam \d+ metre, yaklaşık \d+ dakika, \d+ adım\. İlk adım: .+/,
    );
    expect(
      screen.getByText(
        tr.route.result.fromTo.replace('{{from}}', rekEntrance.label).replace('{{to}}', focus.name),
      ),
    ).toBeTruthy();
    // İlk adım önizlemesi kart genişleyince görünür (büyük yazıda varsayılan açık).
    expect(screen.getByTestId('result-first-step').props.accessibilityLabel).toMatch(
      /^Adım 1, toplam \d+: /,
    );
    expect(screen.getByTestId('result-title').props.children).toBe(focus.name);
    expect(screen.getByText(tr.route.fixtureBanner)).toBeTruthy();
  });

  it('"Adımları göster" aynı parametrelerle adım ekranını açar', async () => {
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId('result-show-steps'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/route/steps',
      params: expect.objectContaining({ ...DEST, ...START_PLACE }),
    });
  });

  it('rota çizgisi sarmalayıcıya geçer: çizgi + kenarlık, başlangıç/bitiş işaretçileri, haritaya sığdırma', async () => {
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');

    const line = screen.getByTestId('route-line');
    const casing = screen.getByTestId('route-casing');
    expect(line.props.coordinates.length).toBeGreaterThan(2);
    expect(line.props.strokeWidth).toBeGreaterThanOrEqual(6);
    // Kenarlık çizgiden kalın: renkten bağımsız ayrışma.
    expect(casing.props.strokeWidth).toBeGreaterThan(line.props.strokeWidth);
    expect(line.props.coordinates[0]).toMatchObject({ latitude: expect.any(Number) });
    const labels = screen.getAllByTestId('mock-marker').map((m) => m.props.accessibilityLabel);
    expect(labels).toEqual(
      expect.arrayContaining([`Başlangıç: ${rekEntrance.label}`, `Hedef: ${focus.name}`]),
    );
    // Harita hazır olunca rotaya sığdırılır.
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    expect(mapMock.fitToCoordinates).toHaveBeenCalledWith(
      line.props.coordinates,
      expect.objectContaining({ edgePadding: expect.any(Object) }),
    );
    expect(screen.getByLabelText(tr.route.result.mapLabel)).toBeTruthy();
  });

  it('bilinmeyen/yeni alanlı yanıt (ramp adımı) ekranı bozmaz', async () => {
    const route = JSON.parse(JSON.stringify(stairsFixture)) as RouteResponse;
    route.written_steps[1] = {
      ...route.written_steps[1],
      instruction_key: 'route.step.elevator',
      road_name: null,
      is_steps: false,
    };
    calc.mockResolvedValue(route);
    mockParams = { ...DEST, ...START_PLACE };
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText('Asansörü kullanın (Kampüs Ana Caddesi).')).toBeTruthy();
  });

  it('no_route (C7): neden, çıkış yolları; "Başka başlangıç seç" başlangıç seçimine döner', async () => {
    calc.mockRejectedValue(new RouteApiError('route.error.no_route'));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByTestId('result-no-route')).toBeTruthy();
    expect(screen.getByText(tr.route.result.noRouteTitle)).toBeTruthy();
    expect(screen.getByText('Bu iki nokta arasında erişilebilir rota bulunamadı.')).toBeTruthy();
    expect(screen.queryByTestId('result-show-steps')).toBeNull();
    await fireEvent.press(screen.getByTestId('result-change-start'));
    // TD-26: geçmiş büyümesin; yığındaki ekrana dönülür.
    expect(mockDismissTo).toHaveBeenCalledWith({
      pathname: '/route/start',
      params: expect.objectContaining({ dName: focus.name }),
    });
    await fireEvent.press(screen.getByTestId('result-change-destination'));
    expect(mockDismissTo).toHaveBeenCalledWith('/route/destination');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('kalıcı hatada route.error.* metni; "Tekrar dene" yok, çıkış yolları var', async () => {
    calc.mockRejectedValueOnce(new RouteApiError('route.error.out_of_campus'));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.error.out_of_campus)).toBeTruthy();
    // Kalıcı hata: "Tekrar dene" yok; başlangıcı ya da hedefi değiştirme yolu var.
    expect(screen.queryByTestId('result-retry')).toBeNull();
    expect(screen.getByTestId('result-change-start')).toBeTruthy();
    expect(screen.getByTestId('result-change-destination')).toBeTruthy();
    expect(calc).toHaveBeenCalledTimes(1);
  });

  it('ağ hatasında ağ metni gösterilir', async () => {
    calc.mockRejectedValue(new RouteApiError('errors.network'));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.errors.network)).toBeTruthy();
  });

  it('"Bulunduğum yer": konum alınır ve başlangıç olarak RPC katmanına gider', async () => {
    mockParams = { ...DEST, sHere: '1' };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('result-summary');
    expect(calc).toHaveBeenCalledWith(
      expect.objectContaining({
        start: { lat: 40.995, lng: 39.772, name: tr.route.start.here },
      }),
    );
  });

  it('"Bulunduğum yer" ama konum izni yok: açıklama ve çıkış yolları, RPC çağrılmaz', async () => {
    getPermission.mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    } as never);
    mockParams = { ...DEST, sHere: '1' };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByTestId('result-locate-failed')).toBeTruthy();
    expect(screen.getByText(tr.route.result.locateFailed)).toBeTruthy();
    expect(calc).not.toHaveBeenCalled();
  });

  it('eksik parametre: açıklayıcı durum, RPC çağrılmaz', async () => {
    mockParams = { ...DEST };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(screen.getByTestId('result-missing')).toBeTruthy();
    expect(calc).not.toHaveBeenCalled();
  });

  it('ayrıntılar açılınca kart büyür ve ayrıntıların başına kayar; kapanınca başa döner', async () => {
    setFontScale(1);
    const reduce = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');
    const sheet = () => screen.getByTestId('result-sheet');
    const maxHeight = () => StyleSheet.flatten(sheet().props.style).maxHeight as number;
    const scrollTo = jest.spyOn(ScrollView.prototype as never, 'scrollTo' as never);
    const closed = maxHeight();
    const layout = (testID: string, y: number) =>
      fireEvent(screen.getByTestId(testID), 'layout', { nativeEvent: { layout: { y } } });
    await layout('result-summary', 12);
    await layout('result-toggle', 100);

    await fireEvent.press(screen.getByTestId('result-toggle'));
    expect(maxHeight()).toBeCloseTo(closed * 1.5);
    await fireEvent(sheet(), 'contentSizeChange', 390, 900);
    await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith({ y: 112, animated: true }));

    reduce.mockResolvedValue(true);
    await fireEvent.press(screen.getByTestId('result-toggle'));
    expect(maxHeight()).toBeCloseTo(closed);
    await fireEvent(sheet(), 'contentSizeChange', 390, 300);
    await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false }));
  });

  it('harita alçaksa denetimler yan yana, yeterince yüksekse dikey', async () => {
    setFontScale(1);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');
    const direction = () =>
      StyleSheet.flatten(screen.getByTestId('map-controls').props.style).flexDirection;
    const layout = (height: number) =>
      fireEvent(screen.getByTestId('result-map'), 'layout', {
        nativeEvent: { layout: { height } },
      });

    expect(direction()).toBeUndefined();
    await layout(160);
    expect(direction()).toBe('row');
    await layout(400);
    expect(direction()).toBeUndefined();
  });

  it('şerit yoksa (canlı veri) sarmalayıcı boşluğu da yok', async () => {
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    expect(screen.getByTestId('result-banner')).toBeTruthy();
    await screen.unmount();

    process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
    mockParams = {};
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    expect(screen.queryByTestId('result-banner')).toBeNull();
  });

  it('hedef yokken düğme "Hedef seç"', async () => {
    mockParams = {};
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    const button = screen.getByTestId('result-missing-action');
    expect(button.props.accessibilityLabel).toBe(tr.route.result.chooseDestination);
    expect(button.props.accessibilityHint).toBe(tr.route.result.chooseDestinationHint);
  });

  it('profil satırı "Değiştir" ile profil ekranını açar', async () => {
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId('route-profile-change'));
    expect(mockPush).toHaveBeenCalledWith('/profile');
  });

  it('etkin olmayan profil seçiliyse RPC yedek profille (hareket_kisitli) çağrılır ve satır bunu gösterir', async () => {
    await AsyncStorage.setItem(PROFILE_KEY, 'gorme_engelli');
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('result-summary');
    expect(calc.mock.calls[0][0].profile).toBe('hareket_kisitli');
    expect(screen.getAllByTestId('route-profile-name')[0].props.children).toBe(
      'Seçtiğiniz profil: Görme engelli',
    );
    // Rota o profille hesaplanmadığı için "Rota profili" denmez.
    expect(screen.queryByLabelText(/Rota profili/)).toBeNull();
    const name = screen.getAllByTestId('route-profile-name')[0];
    expect(name.props.accessible).toBe(true);
    expect(name.props.accessibilityLabel).toBe(
      'Seçtiğiniz profil: Görme engelli. Bu profil henüz hazır değil. Merdivensiz rota hesaplanır.',
    );
    // Not görünür ama ekran okuyucuda yinelenmez.
    expect(screen.queryByTestId('route-profile-unsupported')).toBeNull();
    const note = screen.getByTestId('route-profile-unsupported', { includeHiddenElements: true });
    expect(note.props.importantForAccessibility).toBe('no-hide-descendants');
    // Simge ile ad birlikte; "Değiştir" aynı satırda, ardından gelir.
    const siblings = screen
      .getByTestId('route-profile-line')
      .children.map((c) => (typeof c === 'string' ? c : c.props.testID));
    expect(siblings).toEqual([undefined, 'route-profile-change']);
    expect(screen.getByTestId('icon-visibility', HIDDEN_ICONS)).toBeTruthy();
  });

  it('canlı kaynakta fixture şeridi yok', async () => {
    process.env.EXPO_PUBLIC_DATA_SOURCE = 'live';
    calc.mockResolvedValue(stairsFixture as unknown as RouteResponse);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('result-summary');
    expect(screen.queryByText(tr.route.fixtureBanner)).toBeNull();
  });
});

describe('adım listesi (C6)', () => {
  beforeEach(() => {
    mockParams = { ...DEST, ...START_PLACE };
  });

  it('her adım "Adım n / toplam: metin" olarak okunur; kısaltmasız', async () => {
    calc.mockResolvedValue(stairsFixture as unknown as RouteResponse);
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    const total = stairsFixture.written_steps.length;
    const first = await screen.findByTestId('step-1');
    expect(first.props.accessibilityLabel).toMatch(new RegExp(`^Adım 1, toplam ${total}: `));
    expect(first.props.accessibilityLabel).toContain('metre');
    expect(first.props.accessibilityLabel).not.toMatch(/\d m\b/);
    // Görünür metin kısa birimli.
    expect(screen.getAllByText(/\d+ m\b/).length).toBeGreaterThan(0);
    const last = screen.getByTestId(`step-${total}`);
    expect(last.props.accessibilityLabel).toContain(
      `Adım ${total}, toplam ${total}: Hedefe ulaştınız`,
    );
    expect(screen.getByTestId('steps-summary').props.accessibilityLabel).toMatch(/metre/);
  });

  it('merdivenli adım simge + "Uyarı" metniyle işaretlenir; merdivensiz adımda simge yok', async () => {
    calc.mockResolvedValue(stairsFixture as unknown as RouteResponse);
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('step-1');
    const stairsIndex = stairsFixture.written_steps.findIndex((s) => s.is_steps) + 1;
    const row = screen.getByTestId(`step-${stairsIndex}`);
    expect(row.props.accessibilityLabel).toContain('Uyarı: bu bölüm merdiven içerir.');
    expect(screen.getAllByTestId('stairs-mark', { includeHiddenElements: true })).toHaveLength(
      stairsFixture.written_steps.filter((s) => s.is_steps).length,
    );
    expect(screen.getByTestId('step-1').props.accessibilityLabel).not.toContain('Uyarı');
  });

  it('adım metni instruction alanından değil i18n anahtarlarından gelir', async () => {
    calc.mockResolvedValue(stairsFixture as unknown as RouteResponse);
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('step-1');
    expect(screen.queryByText(/ekranda kullanılmaz/)).toBeNull();
  });

  it('"Haritada göster" geri döner; yükleniyor ve hata durumları', async () => {
    mockCanGoBack = true;
    let release!: () => void;
    mockDelay = new Promise<void>((r) => (release = r));
    calc.mockImplementationOnce(async () => {
      await mockDelay;
      throw new RouteApiError('route.error.generic');
    });
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    expect(screen.getByText(tr.route.result.loading)).toBeTruthy();
    await act(async () => release());
    expect(await screen.findByText(tr.route.error.generic)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('steps-show-on-map'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('başlık hedef adını içerir', async () => {
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    expect((await screen.findByTestId('screen-title')).props.children).toBe(
      `${focus.name}: rota adımları`,
    );
  });
});

describe('akış: hedef -> başlangıç -> sonuç', () => {
  // Tek ağaç: router.push parametreleri bir sonraki ekrana taşır (gerçek yönlendirici yerine).
  let setView: (v: 'destination' | 'start' | 'result') => void = () => {};
  function Flow() {
    const [view, set] = useState<'destination' | 'start' | 'result'>('destination');
    setView = set;
    return view === 'destination' ? (
      <RouteDestinationScreen />
    ) : view === 'start' ? (
      <RouteStartScreen />
    ) : (
      <RouteResultScreen />
    );
  }

  it('parametreler ekranlar arasında kesintisiz taşınır', async () => {
    mockPush.mockImplementation((href: { pathname: string; params: Record<string, string> }) => {
      mockParams = { ...href.params };
      setView(href.pathname.split('/').pop() as 'start' | 'result');
    });
    await render(<Flow />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId(`destination-item-${focus.id}`));
    expect(await screen.findByTestId('start-destination')).toBeTruthy();
    await fireEvent.press(await screen.findByTestId(`start-option-${rekEntrance.id}`));
    await fireEvent.press(screen.getByTestId('start-submit'));

    expect(await screen.findByTestId('result-summary')).toBeTruthy();
    expect(screen.getByTestId('result-title').props.children).toBe(focus.name);
    expect(calc).toHaveBeenCalledWith(
      expect.objectContaining({
        start: expect.objectContaining({ name: rekEntrance.label }),
        end: expect.objectContaining({ name: focus.name }),
      }),
    );
  });
});

// Ağaçtaki testID sırası (okuma sırası yaklaşığı; gerçek ekran okuyucu sırası cihazda doğrulanmadı).
function idOrder(): string[] {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const node = n as { props?: { testID?: string }; children?: unknown };
    if (node.props?.testID) out.push(node.props.testID);
    walk(node.children);
  };
  walk(screen.toJSON());
  return out;
}

const original = Dimensions.get('window');
const setFontScale = (fontScale: number) =>
  Dimensions.set({ window: { ...original, fontScale }, screen: Dimensions.get('screen') });

describe('rota sonucu: konum paylaşımı, duyuru, uyarılar', () => {
  afterEach(() => setFontScale(original.fontScale));
  beforeEach(() => {
    mockParams = { ...DEST, ...START_PLACE };
  });

  it('"Bulunduğum yer" rota başına bir kez okunur: adım ekranı farklı konum dönse de yeniden yüklenmez', async () => {
    mockParams = { ...DEST, sHere: '1' };
    getPosition.mockClear();
    getPosition
      .mockResolvedValueOnce({ coords: { latitude: 40.995, longitude: 39.772 } } as never)
      .mockResolvedValue({ coords: { latitude: 40.9961, longitude: 39.7731 } } as never);
    const wrapper = createWrapper();
    await render(<RouteResultScreen />, { wrapper });
    await screen.findByTestId('result-summary');
    await screen.unmount();

    await render(<RouteStepsScreen />, { wrapper });
    // Önbellekteki rota hemen görünür: yükleniyor yok, ikinci rota hesabı yok.
    expect(screen.queryByText(tr.route.result.loading)).toBeNull();
    expect(screen.getByTestId('step-1')).toBeTruthy();
    expect(getPosition).toHaveBeenCalledTimes(1);
    expect(calc).toHaveBeenCalledTimes(1);
  });

  it('GPS titreşimi (5. ondalık altı) sorgu anahtarını değiştirmez', async () => {
    mockParams = { ...DEST, sHere: '1' };
    getPosition.mockResolvedValue({
      coords: { latitude: 40.9950001, longitude: 39.7720004 },
    } as never);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');
    expect(calc).toHaveBeenCalledWith(
      expect.objectContaining({ start: expect.objectContaining({ lat: 40.995, lng: 39.772 }) }),
    );
  });

  it('rota hazır (iOS): "Rota hazır: mesafe, süre, ilk adım" gecikmeli duyurulur; yeniden hesapta yine', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const client = createQueryClient({ retry: false, gcTime: Infinity });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>
        <ProfileProvider>{children}</ProfileProvider>
      </QueryClientProvider>
    );
    await render(<RouteResultScreen />, { wrapper });
    const ready = (c: [string][]) => c.filter(([m]) => m.startsWith('Rota hazır:'));
    await waitFor(() => expect(ready(announce.mock.calls)).toHaveLength(1));
    expect(ready(announce.mock.calls)[0][0]).toMatch(
      /^Rota hazır: Toplam \d+ metre, yaklaşık \d+ dakika, \d+ adım\. İlk adım: /,
    );

    // Profil değişimi/yeniden hesap: veri yenilenince aynı duyuru tekrarlanır.
    await act(async () => {
      await client.refetchQueries({ queryKey: ['route'] });
    });
    await waitFor(() => expect(ready(announce.mock.calls)).toHaveLength(2));
  });

  it("rota hazır (Android): yükleniyor ve özet aynı canlı bölge Text'inde", async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    let release!: () => void;
    mockDelay = new Promise<void>((r) => (release = r));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    const loading = screen.getByTestId('result-loading');
    expect(loading.props.accessibilityLiveRegion).toBe('polite');
    await act(async () => release());
    const summary = await screen.findByTestId('result-summary-text');
    expect(summary.props.accessibilityLiveRegion).toBe('polite');
    expect(summary.props.accessibilityLabel).toMatch(/^Rota hazır: /);
  });

  it('haritada konum denetimleri var; yakınlaştır haritaya gider; konum alınır ve haritaya kaydırılır', async () => {
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });

    await fireEvent.press(screen.getByTestId('map-control-zoom-in'));
    expect(mapMock.animateToRegion).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('map-control-zoom-out'));
    expect(mapMock.animateToRegion).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.getByTestId('map-control-locate').props.accessibilityHint).toBeUndefined(),
    );
    await fireEvent.press(screen.getByTestId('map-control-locate'));
    await waitFor(() =>
      expect(mapMock.animateToRegion).toHaveBeenLastCalledWith(
        expect.objectContaining({ latitude: 40.995, longitude: 39.772 }),
        expect.any(Number),
      ),
    );
  });

  it('konum izni yokken "Konumuma git" nedeni görünür metinle söyler', async () => {
    getPermission.mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    } as never);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');
    await waitFor(() =>
      expect(screen.getByTestId('map-control-locate').props.accessibilityHint).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId('map-control-locate'));
    expect(await screen.findByText(tr.map.location.denied)).toBeTruthy();
  });

  it('harita etiketi: rota yokken "Rota haritası", rota gelince çizgi açıklaması', async () => {
    let release!: () => void;
    mockDelay = new Promise<void>((r) => (release = r));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(screen.getByTestId('map-label').props.accessibilityLabel).toBe(
      tr.route.result.mapLabelEmpty,
    );
    await act(async () => release());
    await screen.findByTestId('result-summary');
    expect(screen.getByTestId('map-label').props.accessibilityLabel).toBe(tr.route.result.mapLabel);
  });

  it('aynı rotayla yeniden render (kart aç/kapat) haritayı yeniden sığdırmaz', async () => {
    setFontScale(1);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    const before = mapMock.fitToCoordinates.mock.calls.length;
    expect(before).toBe(1);

    await fireEvent.press(screen.getByTestId('result-toggle'));
    await fireEvent.press(screen.getByTestId('result-toggle'));
    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(before);
  });

  it('desteklenmeyen profil: rota yine gösterilir, uyarı şeridi yazılıdır; etkin profilde yok', async () => {
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');
    expect(screen.queryByTestId('route-profile-unsupported')).toBeNull();
    await screen.unmount();

    await AsyncStorage.setItem(PROFILE_KEY, 'gorme_engelli');
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');
    const strip = screen.getByTestId('route-profile-unsupported', HIDDEN_ICONS);
    // Kutusuz tek metin: kenarlık yok, ekran okuyucu metni profil adının etiketinden okur.
    expect(StyleSheet.flatten(strip.props.style).borderWidth).toBeUndefined();
    expect(strip).toHaveTextContent(/Merdivensiz rota hesaplanır\./);
    const note = screen.getByText(
      'Bu profil henüz hazır değil. Merdivensiz rota hesaplanır.',
      HIDDEN_ICONS,
    );
    expect(StyleSheet.flatten(note.props.style).color).toBe(colors.text.primary);
  });

  it('"Değiştir" düğmesinin etiketi "Profili değiştir"', async () => {
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    expect(screen.getByTestId('route-profile-change').props.accessibilityLabel).toBe(
      'Profili değiştir',
    );
  });

  it('büyük yazıda (2.0) ekran tek ScrollView: özet haritadan önce, harita küçük kutuda, kart açık', async () => {
    setFontScale(2);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');

    const scroll = screen.getByTestId('result-scroll');
    expect(scroll).toBeTruthy();
    expect(screen.queryByTestId('result-sheet')).toBeNull();
    const order = idOrder();
    expect(order.indexOf('result-summary')).toBeLessThan(order.indexOf('result-map-small'));
    expect(order.indexOf('result-summary')).toBeLessThan(order.indexOf('mock-map-view'));
    expect(screen.getByTestId('result-toggle').props.accessibilityState.expanded).toBe(true);
    expect(screen.getByTestId('result-first-step')).toBeTruthy();
  });

  it('normal yazıda özet ağaçta haritadan önce (okuma sırası); kart kapalı açılır, düğme açar', async () => {
    setFontScale(1);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-summary');

    expect(screen.queryByTestId('result-scroll')).toBeNull();
    const order = idOrder();
    expect(order.indexOf('result-summary')).toBeLessThan(order.indexOf('mock-map-view'));
    const toggle = screen.getByTestId('result-toggle');
    expect(toggle.props.accessibilityState.expanded).toBe(false);
    expect(toggle.props.accessibilityLabel).toBe(tr.route.result.toggleShow);
    // Kapalıyken de özet ve "Adımları göster" erişilebilir; ayrıntılar gizli.
    expect(screen.getByTestId('result-show-steps')).toBeTruthy();
    expect(screen.queryByTestId('result-first-step')).toBeNull();

    await fireEvent.press(toggle);
    expect(screen.getByTestId('result-toggle').props.accessibilityState.expanded).toBe(true);
    expect(screen.getByTestId('result-first-step')).toBeTruthy();
    expect(screen.getByTestId('result-change-start')).toBeTruthy();
  });

  it('zaten hedefte: "Adımları göster" gizli, mesaj yazılı', async () => {
    calc.mockResolvedValue(alreadyFixture as unknown as RouteResponse);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('result-summary');
    expect(screen.getByText(tr.route.result.alreadyThere)).toBeTruthy();
    expect(screen.queryByTestId('result-show-steps')).toBeNull();
  });

  it('geçmiş yoksa (derin bağlantı) çıkışlar replace kullanır', async () => {
    mockCanGoBack = false;
    calc.mockRejectedValue(new RouteApiError('route.error.no_route'));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId('result-change-start'));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/route/start',
      params: expect.objectContaining({ dName: focus.name }),
    });
    await fireEvent.press(screen.getByTestId('result-change-destination'));
    expect(mockReplace).toHaveBeenCalledWith('/route/destination');
    expect(mockDismissTo).not.toHaveBeenCalled();
  });

  it('geçici hatada (genel, ağ) "Tekrar dene" kalır ve çalışır', async () => {
    calc.mockRejectedValueOnce(new RouteApiError('route.error.generic'));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId('result-retry'));
    expect(await screen.findByTestId('result-summary')).toBeTruthy();
    expect(calc).toHaveBeenCalledTimes(2);
  });

  it('fixture: kampüs dışı başlangıç out_of_campus hatası verir (C7 yolu)', async () => {
    mockParams = { ...DEST, sLat: '41.5', sLng: '39.77', sName: 'Dışarıda', sKind: 'poi' };
    calc.mockImplementation(actualCalc);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.error.out_of_campus)).toBeTruthy();
    expect(screen.queryByTestId('result-retry')).toBeNull();
  });

  it('fixture: route-errors.json noktasından hareket kısıtlı rota yok (no_route, C7)', async () => {
    const n = routeErrors.noRoute[0];
    mockParams = {
      ...DEST,
      sLat: String(n.lat),
      sLng: String(n.lng),
      sName: n.label,
      sKind: 'entrance',
    };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByTestId('result-no-route')).toBeTruthy();
    expect(screen.getByText(tr.route.error.no_route)).toBeTruthy();
    expect(screen.queryByTestId('result-retry')).toBeNull();
  });
});

describe('adım ekranı: konum, hata, zaten hedefte', () => {
  beforeEach(() => {
    mockParams = { ...DEST, ...START_PLACE };
  });

  it('konum alınamadı: doğru metin ve "Başka başlangıç seç"', async () => {
    getPermission.mockResolvedValue({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    } as never);
    mockParams = { ...DEST, sHere: '1' };
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.result.locateFailed)).toBeTruthy();
    expect(screen.queryByText(tr.route.result.missing)).toBeNull();
    await fireEvent.press(screen.getByTestId('steps-change-start'));
    expect(mockDismissTo).toHaveBeenCalledWith({
      pathname: '/route/start',
      params: expect.objectContaining({ dName: focus.name }),
    });
  });

  it('no_route: çıkış düğmeleri var, "Tekrar dene" yok', async () => {
    calc.mockRejectedValue(new RouteApiError('route.error.no_route'));
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    expect(await screen.findByTestId('steps-change-start')).toBeTruthy();
    expect(screen.getByTestId('steps-change-destination')).toBeTruthy();
    expect(screen.queryByTestId('steps-retry')).toBeNull();
  });

  it('ağ hatasında "Tekrar dene" kalır', async () => {
    calc.mockRejectedValueOnce(new RouteApiError('errors.network'));
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId('steps-retry'));
    expect(await screen.findByTestId('step-1')).toBeTruthy();
  });

  it('liste "list" rolünde ve başlıklı; yükleniyor -> özet aynı bölgede (Android canlı bölge)', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    let release!: () => void;
    mockDelay = new Promise<void>((r) => (release = r));
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    expect(screen.getByTestId('steps-status').props.accessibilityLiveRegion).toBe('polite');
    await act(async () => release());
    const list = await screen.findByTestId('steps-list');
    expect(list.props.accessibilityRole).toBe('list');
    expect(screen.getByTestId('steps-summary').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText(tr.route.steps.listLabel)).toBeTruthy();
  });

  it('zaten hedefte: aynı mesaj, adım listesi yok', async () => {
    calc.mockResolvedValue(alreadyFixture as unknown as RouteResponse);
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    expect(await screen.findByTestId('steps-already')).toBeTruthy();
    expect(screen.getByText(tr.route.result.alreadyThere)).toBeTruthy();
    expect(screen.queryByTestId('steps-list')).toBeNull();
  });

  it('"Haritada göster": geçmiş yoksa sonuç ekranına replace', async () => {
    mockCanGoBack = false;
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId('steps-show-on-map'));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/route/result',
      params: expect.objectContaining({ ...DEST, ...START_PLACE }),
    });
  });
});

describe('başlangıç ve hedef ekranı: erişilebilirlik', () => {
  it('başlangıç: radiogroup yalnızca seçenekleri sarar; başlık ve hata/yükleniyor dışarıda; satırda ipucu yok', async () => {
    mockParams = { ...DEST };
    let release!: () => void;
    mockDelay = new Promise<void>((r) => (release = r));
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    expect(screen.getByTestId('start-loading')).toBeTruthy();
    const group = screen.getByTestId('start-radiogroup');
    expect(within(group).queryByTestId('start-loading')).toBeNull();
    expect(within(group).queryByRole('header')).toBeNull();
    await act(async () => release());
    const card = await screen.findByTestId(`start-option-${rekEntrance.id}`);
    expect(card.props.accessibilityHint).toBeUndefined();
    expect(screen.getByRole('header', { name: tr.route.start.radioGroup })).toBeTruthy();
  });

  it("başlangıç: durak ve otopark POI'leri kendi gruplarında; seçilince koordinat gider", async () => {
    mockParams = { ...DEST };
    const data = JSON.parse(JSON.stringify(places));
    data.pois = [
      {
        id: 'p-park',
        building_id: null,
        default_entrance_id: null,
        name: 'Otopark X',
        category: 'parking',
        lat: 40.995,
        lng: 39.77,
      },
      {
        id: 'p-stop',
        building_id: null,
        default_entrance_id: null,
        name: 'Durak Y',
        category: 'transit',
        lat: 40.996,
        lng: 39.771,
      },
      {
        id: 'p-cafe',
        building_id: null,
        default_entrance_id: null,
        name: 'Kafe Z',
        category: 'dining',
        lat: 40.996,
        lng: 39.772,
      },
    ];
    placesMock.mockResolvedValue(data);
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.start.sectionTransit)).toBeTruthy();
    expect(screen.getByText(tr.route.start.sectionParking)).toBeTruthy();
    expect(screen.getByTestId('start-option-p-stop').props.accessibilityLabel).toBe(
      `Durak Y, ${tr.route.category.transit}`,
    );
    expect(screen.queryByTestId('start-option-p-cafe')).toBeNull();
    await fireEvent.press(screen.getByTestId('start-option-p-stop'));
    await fireEvent.press(screen.getByTestId('start-submit'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/route/result',
      params: expect.objectContaining({ sName: 'Durak Y', sLat: '40.996' }),
    });
  });

  it('başlangıç: kapılar "Kapılar" grubunda ve "Kampüs kapısı" diye okunur; binaya bağlı other yok', async () => {
    mockParams = { ...DEST };
    const data = JSON.parse(JSON.stringify(places));
    const other = { default_entrance_id: null, category: 'other', lat: 40.995, lng: 39.77 };
    data.pois = [
      { ...other, id: 'p-gate', building_id: null, name: 'Kapı X' },
      { ...other, id: 'p-wc', building_id: focus.id, name: 'Engelli WC' },
    ];
    placesMock.mockResolvedValue(data);
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    expect(await screen.findByRole('header', { name: tr.route.start.sectionGates })).toBeTruthy();
    expect(screen.getByTestId('start-option-p-gate').props.accessibilityLabel).toBe(
      `Kapı X, ${tr.route.kind.gate}`,
    );
    expect(screen.getByText(tr.route.kind.gate)).toBeTruthy();
    expect(screen.queryByTestId('start-option-p-wc')).toBeNull();
  });

  it('başlangıç: kapı yoksa "Kapılar" başlığı yok', async () => {
    mockParams = { ...DEST };
    placesMock.mockResolvedValue({ ...JSON.parse(JSON.stringify(places)), pois: [] });
    await render(<RouteStartScreen />, { wrapper: createWrapper() });

    await screen.findByTestId(`start-option-${rekEntrance.id}`);
    expect(screen.queryByText(tr.route.start.sectionGates)).toBeNull();
  });

  it('başlangıç gönderilince paylaşılan konum silinir (yeni rota yeniden okur)', async () => {
    const { setHerePosition, getHerePosition } =
      jest.requireActual<typeof import('@/route/here-position')>('@/route/here-position');
    setHerePosition({ lat: 1, lng: 2 });
    mockParams = { ...DEST };
    await render(<RouteStartScreen />, { wrapper: createWrapper() });
    await fireEvent.press(await screen.findByTestId(`start-option-${rekEntrance.id}`));
    await fireEvent.press(screen.getByTestId('start-submit'));
    expect(getHerePosition()).toBeNull();
  });

  it('hedef: görünür etiket ekran okuyucudan gizli, silme düğmesi ikon + etiket, silince odak kutuya', async () => {
    const setFocus = jest.mocked(focusNode);
    setFocus.mockClear();
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });
    await screen.findByText(focus.name);

    expect(screen.getByText(tr.route.destination.searchLabel).props.accessible).toBe(false);
    const row = screen.getByTestId(`destination-item-${focus.id}`);
    expect(row.props.accessibilityHint).toBeUndefined();
    await fireEvent.changeText(screen.getByTestId('destination-search'), 'mü');
    const clear = await screen.findByTestId('destination-clear');
    expect(clear.props.accessibilityLabel).toBe(tr.route.destination.clear);
    expect(screen.getByTestId('icon-close', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('✕')).toBeNull();
    await fireEvent.press(clear);
    expect(screen.getByTestId('destination-search').props.value).toBe('');
    await waitFor(() => expect(setFocus).toHaveBeenCalled());
  });

  it('hedef: durum bölgesi hep bağlı; yüklenince "N hedef listelendi" duyurulur (iOS)', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    let release!: () => void;
    mockDelay = new Promise<void>((r) => (release = r));
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });

    const status = screen.getByTestId('destination-loading');
    expect(status.props.children).toBe(tr.route.destination.loading);
    await act(async () => release());
    await waitFor(() => expect(announce).toHaveBeenCalledWith('1 hedef listelendi'));
  });

  it('sonuç 0: sayaç duyurulmaz, yalnızca "sonuç yok" mesajı', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });
    await screen.findByText(focus.name);
    await fireEvent.changeText(screen.getByTestId('destination-search'), 'zzzz');

    await screen.findByTestId('destination-empty');
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith(expect.stringContaining('için sonuç yok')),
    );
    expect(announce).not.toHaveBeenCalledWith('0 sonuç');
  });
});

describe('basamaksız girişi olmayan bina uyarısı', () => {
  const text = tr.route.noAccessibleEntranceInfo;
  const spoken = `${tr.common.status.warning} ${text}`;
  // Örnek veride odak binanın hiçbir girişi basamaksız değil (Aralık 2026 saha ölçümü).
  const warnings = () => announce.mock.calls.filter(([m]) => String(m).includes(text));

  afterEach(() => setFontScale(original.fontScale));
  beforeEach(async () => {
    await AsyncStorage.clear();
    announce.mockClear();
    // Normal yazı: alt kart kapalı açılır.
    await act(async () => setFontScale(1));
    mockParams = { ...DEST, ...START_PLACE, dCode: focus.code };
  });

  it('sonuç: kart kapalıyken görünür; "Uyarı:" etiketli; iOS özetle tek duyuruda bir kez', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByLabelText(spoken)).toBeTruthy();
    expect(screen.queryByTestId('result-first-step')).toBeNull();
    await waitFor(() => expect(warnings()).toHaveLength(1));
    expect(warnings()[0][0]).toMatch(/^Rota hazır: .+ Uyarı: /);
    // Özetin kendi etiketi uyarıyı yinelemez (şerit ayrı öğe).
    expect(screen.getByTestId('result-summary-text').props.accessibilityLabel).not.toContain(text);
  });

  it('sonuç (Android): şerit, önceden bağlı canlı bölgeye gelir', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByText(text);
    expect(screen.getByTestId('result-entrance-warning-region').props.accessibilityLiveRegion).toBe(
      'polite',
    );
    expect(announce).not.toHaveBeenCalled();
  });

  it('adım listesi: uyarı listeden önce; düğme olmadığı için kısa cümle', async () => {
    await render(<RouteStepsScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('steps-list');
    expect(await screen.findByTestId('steps-entrance-warning')).toBeTruthy();
    expect(screen.getByText(tr.route.noAccessibleEntrance)).toBeTruthy();
    expect(screen.queryByText(text)).toBeNull();
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('steps-entrance-warning')).toBeLessThan(tree.indexOf('steps-list'));
  });

  it("URL'de bina kodu ve tür olmasa da görünür", async () => {
    mockParams = { ...DEST, ...START_PLACE, dKind: 'point' };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('zaten hedefteyken görünür', async () => {
    calc.mockResolvedValue(alreadyFixture as RouteResponse);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('result-already');
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('erişilebilir giriş varsa yok', async () => {
    // Kendi verisi: odak binanın ana girişi erişilebilir (ortak fixture değişmez).
    const data = JSON.parse(JSON.stringify(places));
    for (const e of data.entrances) if (e.id === focusEntrance.id) e.is_accessible = true;
    placesMock.mockResolvedValue(data);
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('result-summary');
    await waitFor(() => expect(placesMock).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(text)).toBeNull();
  });

  it('rota hatasında yok', async () => {
    calc.mockRejectedValue(new RouteApiError('route.error.no_route'));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('result-no-route-reason');
    expect(screen.queryByText(text)).toBeNull();
  });

  it('yer verisi yüklenemezse rota ekranı çalışır, uyarı yok', async () => {
    placesMock.mockRejectedValue(new RouteApiError('route.error.generic'));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByTestId('result-summary')).toBeTruthy();
    expect(screen.getByTestId('result-show-steps')).toBeTruthy();
    expect(screen.queryByText(text)).toBeNull();
  });
});

describe('bina bilgisi düğmeleri ve uyarı cümlesi (T-110)', () => {
  const codes = [...BUILDING_INFO_CODES];
  afterEach(() => BUILDING_INFO_CODES.splice(0, BUILDING_INFO_CODES.length, ...codes));
  const goInfo = { pathname: '/building/[code]', params: { code: 'KTU-EEMBM' } };

  it('hedef listesi: yalnızca desteklenen binada ayrı düğme; satır rotaya gider', async () => {
    // Canlı gibi: tüm binalar hedef.
    const data = JSON.parse(JSON.stringify(places));
    delete data.destinationBuildingIds;
    placesMock.mockResolvedValue(data);
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });
    await screen.findByText(focus.name);

    const buttons = screen.getAllByText(tr.buildingInfo.title);
    expect(buttons).toHaveLength(1);
    const button = screen.getByTestId(`destination-info-${focus.id}`);
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe(`${tr.buildingInfo.title}, ${focus.name}`);
    const row = screen.getByTestId(`destination-item-${focus.id}`);
    expect(within(row).queryByText(tr.buildingInfo.title)).toBeNull();

    await fireEvent.press(button);
    expect(mockPush).toHaveBeenCalledWith(goInfo);
  });

  it('sonuç: desteklenen binada düğme sayfaya gider', async () => {
    mockParams = { ...DEST, ...START_PLACE, dCode: focus.code };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await fireEvent.press(await screen.findByTestId('result-building-info'));
    expect(mockPush).toHaveBeenCalledWith(goInfo);
  });

  it('sonuç: uyarı, "Adımları göster", "Bina bilgisi", "Ayrıntıları göster" sırası', async () => {
    await act(async () => setFontScale(1));
    mockParams = { ...DEST, ...START_PLACE, dCode: focus.code };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('result-entrance-warning');

    const tree = JSON.stringify(screen.toJSON());
    const order = [
      'result-entrance-warning',
      'result-show-steps',
      'result-building-info',
      'result-toggle',
    ].map((id) => tree.indexOf(`"${id}"`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await act(async () => setFontScale(original.fontScale));
  });

  it.each(['hata', 'zaten hedefte'])('sonuç (%s): düğme yine görünür', async (state) => {
    if (state === 'hata') calc.mockRejectedValue(new RouteApiError('route.error.no_route'));
    else calc.mockResolvedValue(alreadyFixture as RouteResponse);
    mockParams = { ...DEST, ...START_PLACE, dCode: focus.code };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId(state === 'hata' ? 'result-no-route-reason' : 'result-already');
    expect(screen.getAllByTestId('result-building-info')).toHaveLength(1);
  });

  it('sonuç: liste boşsa düğme yok, kısa uyarı cümlesi', async () => {
    BUILDING_INFO_CODES.splice(0);
    mockParams = { ...DEST, ...START_PLACE, dCode: focus.code };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.noAccessibleEntrance)).toBeTruthy();
    expect(screen.queryByTestId('result-building-info')).toBeNull();
    expect(screen.queryByText(tr.route.noAccessibleEntranceInfo)).toBeNull();
  });

  it('hedef listesi: liste boşsa düğme yok', async () => {
    BUILDING_INFO_CODES.splice(0);
    await render(<RouteDestinationScreen />, { wrapper: createWrapper() });
    await screen.findByText(focus.name);

    expect(screen.queryByText(tr.buildingInfo.title)).toBeNull();
  });

  it('sonuç: sayfası olmayan binada düğme yok', async () => {
    mockParams = { ...START_PLACE, dLat: '40.998124', dLng: '39.7719712', dName: 'K' };
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    await screen.findByTestId('result-summary');
    expect(screen.queryByTestId('result-building-info')).toBeNull();
  });
});
