import { useEffect as mockUseEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { AccessibilityInfo, Platform } from 'react-native';

import RouteDestinationScreen from '@/app/route/destination';
import RouteResultScreen from '@/app/route/result';
import RouteStartScreen from '@/app/route/start';
import RouteStepsScreen from '@/app/route/steps';
import tr from '@/i18n/locales/tr.json';
import { mapMock } from '@/test/map-mock';
import { createWrapper } from '@/test/query-wrapper';
import { PROFILE_KEY } from '@/profile/storage';
import { calculateRoute } from '@/route/api';
import { RouteApiError } from '@/route/errors';
import places from '@/route/fixtures/places.json';
import stairsFixture from '@/route/fixtures/route-standard-stairs.json';
import type { RouteResponse } from '@/route/types';

// Not: router, harita, konum ve AccessibilityInfo taklittir. Testler "doğru çağrı/prop/etiket"i
// sınar; ekran okuyucunun gerçekte ne okuduğu ve okuma sırası cihazda doğrulanmadı.

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    canGoBack: () => true,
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

const calc = jest.mocked(calculateRoute);
const actualCalc = jest.requireActual<typeof import('@/route/api')>('@/route/api').calculateRoute;
const getPermission = jest.mocked(Location.getForegroundPermissionsAsync);
const getPosition = jest.mocked(Location.getCurrentPositionAsync);

const focus = places.buildings.find((b) => places.destinationBuildingIds.includes(b.id))!;
const focusEntrance = places.entrances.find((e) => e.building_id === focus.id && e.is_accessible)!;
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
  calc.mockReset();
  calc.mockImplementation(actualCalc);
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

    const count = await screen.findByTestId('destination-count');
    expect(count.props.children).toBe('1 sonuç');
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
    expect(empty).toBeTruthy();
    expect(screen.getByText(/zzzz/)).toBeTruthy();
    expect(screen.getByTestId('destination-count').props.children).toBe('0 sonuç');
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
    expect(here.props.accessibilityLabel).toContain(tr.route.start.unavailableA11y);
    expect(here.props.accessibilityLabel).toContain(tr.route.start.hereDeniedReason);
    await fireEvent.press(here);
    expect(screen.getByTestId('start-option-here').props.accessibilityState.checked).toBe(false);
    // Liste yine kullanılabilir.
    await fireEvent.press(await screen.findByTestId(`start-option-${rekEntrance.id}`));
    await fireEvent.press(screen.getByTestId('start-submit'));
    expect(mockPush).toHaveBeenCalledTimes(1);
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
      /^Toplam \d+ metre, yaklaşık \d+ dakika, \d+ adım$/,
    );
    expect(
      screen.getByText(
        tr.route.result.fromTo.replace('{{from}}', rekEntrance.label).replace('{{to}}', focus.name),
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('result-first-step').props.accessibilityLabel).toMatch(
      /^Adım 1 \/ \d+: /,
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
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/route/start',
      params: expect.objectContaining({ dName: focus.name }),
    });
    await fireEvent.press(screen.getByTestId('result-change-destination'));
    expect(mockReplace).toHaveBeenCalledWith('/route/destination');
  });

  it('diğer hatalarda route.error.* metni ve "Tekrar dene"', async () => {
    calc.mockRejectedValueOnce(new RouteApiError('route.error.out_of_campus'));
    await render(<RouteResultScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.route.error.out_of_campus)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('result-retry'));
    expect(await screen.findByTestId('result-summary')).toBeTruthy();
    expect(calc).toHaveBeenCalledTimes(2);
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
      'Profil: Hareket kısıtlı',
    );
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
    expect(first.props.accessibilityLabel).toMatch(new RegExp(`^Adım 1 / ${total}: `));
    expect(first.props.accessibilityLabel).toContain('metre');
    expect(first.props.accessibilityLabel).not.toMatch(/\d m\b/);
    // Görünür metin kısa birimli.
    expect(screen.getAllByText(/\d+ m$/).length).toBeGreaterThan(0);
    const last = screen.getByTestId(`step-${total}`);
    expect(last.props.accessibilityLabel).toContain(`Adım ${total} / ${total}: Hedefe ulaştınız`);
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
