import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';

import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import HomeScreen from '@/app/index';
import { ANNOUNCE_DELAY_MS } from '@/a11y/announce';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { SAMPLE_POINT_ROWS } from '@/points/sample-points';
import { createWrapper } from '@/test/query-wrapper';
import { colors } from '@/theme/tokens';

const mockPush = jest.fn();
let mockSearchParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => mockSearchParams,
}));
jest.mock('@/points/api', () => ({ fetchPointsInBbox: jest.fn() }));
const fetchPoints = jest.mocked(fetchPointsInBbox);

// Not: expo-location, harita ve AccessibilityInfo taklittir. Testler "doğru prop/çağrı yapıldı"yı
// sınar; ekran okuyucunun gerçekte ne okuduğu ve okuma sırası cihazda doğrulanmadı.

const getPermission = jest.mocked(Location.getForegroundPermissionsAsync);
const requestPermission = jest.mocked(Location.requestForegroundPermissionsAsync);
const servicesEnabled = jest.mocked(Location.hasServicesEnabledAsync);
const response = (granted: boolean, status = granted ? 'granted' : 'denied', canAskAgain = true) =>
  ({ granted, status, canAskAgain }) as Location.LocationPermissionResponse;

let announce: jest.SpyInstance;
// Nokta durum mesajları (yükleniyor/boş) de duyurulur; konum duyuruları ayrı sayılır.
const locationAnnounces = () =>
  announce.mock.calls.filter(([m]) => m !== tr.points.loading && m !== tr.points.empty);

type Json = { type: string; props: Record<string, unknown>; children: unknown };
function childNodes(node: Json): Json[] {
  return Array.isArray(node.children)
    ? (node.children.filter((c) => typeof c !== 'string') as Json[])
    : [];
}
function findNode(root: unknown, pred: (n: Json) => boolean): Json | null {
  const roots = Array.isArray(root) ? root : [root];
  for (const r of roots) {
    if (!r || typeof r === 'string') continue;
    const node = r as Json;
    if (pred(node)) return node;
    const found = findNode(childNodes(node), pred);
    if (found) return found;
  }
  return null;
}

beforeEach(() => {
  mockSearchParams = {};
  getPermission.mockReset();
  requestPermission.mockReset();
  servicesEnabled.mockReset();
  getPermission.mockResolvedValue(response(true));
  servicesEnabled.mockResolvedValue(true);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  announce.mockClear();
  mockPush.mockClear();
  fetchPoints.mockReset();
  fetchPoints.mockResolvedValue([...SAMPLE_POINT_ROWS]);
});

afterEach(() => jest.restoreAllMocks());

describe('HomeScreen', () => {
  it('durum çubuğu şeridi güvenli alan yüksekliğinde; dokunmayı engellemez, okuyucudan gizli', async () => {
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
        <HomeScreen />
      </SafeAreaInsetsContext.Provider>,
      { wrapper: createWrapper() },
    );

    const scrim = await screen.findByTestId('home-status-scrim', { includeHiddenElements: true });
    expect(StyleSheet.flatten(scrim.props.style)).toMatchObject({
      height: 47,
      backgroundColor: colors.bg.statusScrim,
    });
    expect(scrim.props.pointerEvents).toBe('none');
    expect(scrim.props.accessibilityElementsHidden).toBe(true);
    expect(scrim.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('başlığı başlık rolüyle ve çeviri dosyasındaki metinle gösterir', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const header = screen.getByRole('header');
    expect(header).toBeTruthy();
    expect(screen.getByText(tr.home.title)).toBe(header);
  });

  it('alt başlığı çeviri dosyasındaki metinle gösterir', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    expect(screen.getByText(tr.home.subtitle)).toBeTruthy();
  });

  it('örnek noktaları (rejected hariç) ve çeviri dosyasındaki harita etiketini gösterir, izin varsa konumu açar', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    await waitFor(() =>
      expect(screen.getByTestId('mock-map-view').props.showsUserLocation).toBe(true),
    );
    expect(screen.getAllByTestId('mock-marker')).toHaveLength(
      SAMPLE_POINT_ROWS.filter((r) => r.status !== 'rejected').length,
    );
    expect(screen.queryByTestId('mock-polyline')).toBeNull();
    expect(screen.getByTestId('mock-map-view').props.showsMyLocationButton).toBe(false);
    expect(screen.getByLabelText(tr.home.mapLabel)).toBeTruthy();
    expect(screen.queryByText(tr.map.location.denied)).toBeNull();
    expect(locationAnnounces()).toHaveLength(0);
  });

  it('harita etiketi accessible öğede, haritadan önce gelir ve MapView accessible değildir', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const label = screen.getByTestId('map-label');
    expect(label.props.accessible).toBe(true);
    expect(label.props.accessibilityLabel).toBe(tr.home.mapLabel);
    const map = screen.getByTestId('mock-map-view');
    expect(map.props.accessible).toBeUndefined();
    // Etiket, MapView ile aynı kapsayıcıda ve ondan önce render edilir (okuma sırası).
    const container = findNode(screen.toJSON(), (n) =>
      childNodes(n).some((c) => c.props.testID === 'mock-map-view'),
    );
    const kids = childNodes(container as Json);
    const mapIndex = kids.findIndex((k) => k.props.testID === 'mock-map-view');
    const labelIndex = kids.findIndex((k) => findNode(k, (n) => n.props.testID === 'map-label'));
    expect(labelIndex).toBeGreaterThanOrEqual(0);
    expect(labelIndex).toBeLessThan(mapIndex);
  });

  it('mesaj yokken şerit ve canlı bölge yoktur (Android)', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await waitFor(() =>
      expect(screen.getByTestId('mock-map-view').props.showsUserLocation).toBe(true),
    );

    expect(screen.queryByTestId('location-notice')).toBeNull();
    // Odak duyurusu kapsayıcısı (T-58) Android'de hep bağlı kalır; mesaj yokken içi boştur.
    expect(
      findNode(
        screen.toJSON(),
        (n) => n.props.accessibilityLiveRegion != null && childNodes(n).length > 0,
      ),
    ).toBeNull();
  });

  it('üst kaplamada ScrollView dokunuşları engellemez (box-none)', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const scroll = findNode(screen.toJSON(), (n) => n.props.persistentScrollbar === true);
    expect(scroll).not.toBeNull();
    expect(scroll?.props.pointerEvents).toBe('box-none');
  });

  describe('üst dolgu (mapPadding)', () => {
    const layout = (height: number) => ({
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height } },
    });
    const fireLayout = async (height: number) => {
      const overlay = screen.getByTestId('home-overlay');
      await act(async () => {
        (overlay.props.onLayout as (e: unknown) => void)(layout(height));
      });
    };
    const mapPadding = () => screen.getByTestId('mock-map-view').props.mapPadding;

    it('üst kaplamanın yüksekliğini haritanın üst dolgusu olarak geçirir', async () => {
      await render(<HomeScreen />, { wrapper: createWrapper() });
      expect(mapPadding().top).toBe(0);

      await fireLayout(237);

      expect(mapPadding()).toEqual({ top: 237, right: 0, bottom: 0, left: 0 });
    });

    it('kaplama yüksekliği değişince (mesaj kartı açılıp kapanınca) dolgu güncellenir', async () => {
      getPermission.mockResolvedValue(response(false, 'denied', false));
      await render(<HomeScreen />, { wrapper: createWrapper() });
      await screen.findByText(tr.map.location.denied);

      await fireLayout(300); // mesaj kartı açık
      expect(mapPadding().top).toBe(300);

      await fireLayout(237); // mesaj kartı kapalı
      expect(mapPadding().top).toBe(237);
    });

    it('aynı yükseklikle ikinci onLayout dolgu nesnesinin kimliğini değiştirmez', async () => {
      await render(<HomeScreen />, { wrapper: createWrapper() });
      await fireLayout(237);
      const first = mapPadding();

      await fireLayout(237);

      expect(mapPadding()).toBe(first);
    });
  });

  it('gövde metinleri en az 2.0 yazı ölçeğine izin verir; başlık 1.3 kalır', async () => {
    getPermission.mockResolvedValue(response(false, 'denied', false));
    await render(<HomeScreen />, { wrapper: createWrapper() });

    expect(screen.getByText(tr.home.title).props.maxFontSizeMultiplier).toBe(1.3);
    expect(screen.getByText(tr.home.subtitle).props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(
      2,
    );
    expect(
      (await screen.findByText(tr.map.location.denied)).props.maxFontSizeMultiplier,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(tr.map.attribution).props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(
      2,
    );
  });

  describe('konum durumu (iOS)', () => {
    beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));

    it('izin reddedilince metin görünür, tek kanaldan (announce) duyurulur, canlı bölge kullanılmaz', async () => {
      getPermission.mockResolvedValue(response(false, 'denied', false));
      await render(<HomeScreen />, { wrapper: createWrapper() });

      const text = await screen.findByText(tr.map.location.denied);
      // Duyuru ekran geçişiyle çakışmasın diye gecikmeli gelir.
      expect(locationAnnounces()).toHaveLength(0);
      await waitFor(() => expect(locationAnnounces()).toHaveLength(1), {
        timeout: ANNOUNCE_DELAY_MS * 6,
      });
      expect(announce).toHaveBeenCalledWith(
        `${tr.common.status.warning} ${tr.map.location.denied}`,
      );
      expect(screen.queryByRole('alert', { name: tr.map.location.denied })).toBeNull();
      let node: typeof text.parent = text;
      while (node) {
        expect(node.props.accessibilityLiveRegion).toBeUndefined();
        node = node.parent;
      }
      expect(screen.getByTestId('mock-map-view').props.showsUserLocation).toBe(false);
      expect(screen.getAllByTestId('mock-marker').length).toBeGreaterThan(0);
      expect(requestPermission).not.toHaveBeenCalled();
    });

    it('konum servisi kapalıyken eylem söyleyen ayrı metni gösterir ve duyurur', async () => {
      servicesEnabled.mockResolvedValue(false);
      await render(<HomeScreen />, { wrapper: createWrapper() });

      expect(await screen.findByText(tr.map.location.servicesDisabled)).toBeTruthy();
      expect(screen.queryByText(tr.map.location.error)).toBeNull();
      await waitFor(
        () =>
          expect(announce).toHaveBeenCalledWith(
            `${tr.common.status.warning} ${tr.map.location.servicesDisabled}`,
          ),
        { timeout: ANNOUNCE_DELAY_MS * 6 },
      );
      expect(screen.getByTestId('mock-map-view').props.showsUserLocation).toBe(false);
    });

    it('izin sorgusu hata verirse çökmez, hata metnini gösterir ve duyurur', async () => {
      getPermission.mockRejectedValue(new Error('hata'));
      await render(<HomeScreen />, { wrapper: createWrapper() });

      expect(await screen.findByText(tr.map.location.error)).toBeTruthy();
      expect(screen.queryByText(tr.map.location.servicesDisabled)).toBeNull();
      await waitFor(
        () =>
          expect(announce).toHaveBeenCalledWith(
            `${tr.common.status.error} ${tr.map.location.error}`,
          ),
        { timeout: ANNOUNCE_DELAY_MS * 6 },
      );
    });
  });

  describe('konum durumu (Android)', () => {
    beforeEach(() => jest.replaceProperty(Platform, 'OS', 'android'));

    it('uyarı metni tek bir polite canlı bölgenin (StatusBanner kapsayıcısı) içindedir; announce ve role=alert yok', async () => {
      getPermission.mockResolvedValue(response(false, 'denied', false));
      await render(<HomeScreen />, { wrapper: createWrapper() });

      const text = await screen.findByText(tr.map.location.denied);
      expect(announce).not.toHaveBeenCalled();
      expect(screen.queryByRole('alert', { name: tr.map.location.denied })).toBeNull();
      // Ortak StatusBanner: hep bağlı kapsayıcı polite canlı bölgedir; tek bir canlı bölge olmalı.
      const liveRegions: unknown[] = [];
      let parent: typeof text.parent = text.parent;
      while (parent) {
        if (parent.props.accessibilityLiveRegion !== undefined) {
          liveRegions.push(parent.props.accessibilityLiveRegion);
        }
        parent = parent.parent;
      }
      expect(liveRegions).toEqual(['polite']);
      expect(screen.getByTestId('mock-map-view').props.showsUserLocation).toBe(false);
    });
  });

  it('üst kartlarda okuma sırası: başlık, durum kartları (O1), sonra "Listede gör"', async () => {
    getPermission.mockResolvedValue(response(false, 'denied', false));
    await render(<HomeScreen />, { wrapper: createWrapper() });

    await screen.findByText(tr.map.location.denied);
    const texts = screen.getAllByText(/./).map((n) => n.props.children);
    const title = texts.indexOf(tr.home.title);
    const list = texts.indexOf(tr.points.list.open);
    expect(title).toBeGreaterThanOrEqual(0);
    expect(texts.indexOf(tr.map.location.denied)).toBeGreaterThan(title);
    expect(list).toBeGreaterThan(texts.indexOf(tr.map.location.denied));
  });

  it('"Listede gör" üst kaplamada durur, haritanın alt çocuklarında değildir', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const button = screen.getByTestId('open-points-list');
    const inside = (rootId: string) =>
      findNode(screen.toJSON(), (n) => n.props.testID === rootId) as Json;
    expect(
      findNode(inside('home-overlay'), (n) => n.props.testID === 'open-points-list'),
    ).not.toBeNull();
    expect(button.props.accessibilityLabel).toBe(tr.points.list.open);
    // Düğme tek yerde (üst kaplama); haritanın alt alanında ikinci bir kopya yok.
    expect(screen.getAllByTestId('open-points-list')).toHaveLength(1);
  });

  it('"Profil" düğmesi üst kaplamada, "Listede gör"den sonra; basınca profil ekranını açar', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const overlay = findNode(screen.toJSON(), (n) => n.props.testID === 'home-overlay') as Json;
    expect(findNode(overlay, (n) => n.props.testID === 'open-profile')).not.toBeNull();
    const ids: string[] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n === 'string') return;
      const node = n as Json;
      const id = node.props?.testID;
      if (id === 'open-points-list' || id === 'open-profile') ids.push(id);
      childNodes(node).forEach(walk);
    };
    walk(overlay);
    expect(ids).toEqual(['open-points-list', 'open-profile']);
    const button = screen.getByTestId('open-profile');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe(tr.home.profileOpen);
    await fireEvent.press(button);
    expect(mockPush).toHaveBeenCalledWith('/profile');
  });

  it('"Nereye?" birincil düğmesi başlıktan hemen sonra, "Listede gör"den önce; hedef listesini açar', async () => {
    await render(<HomeScreen />, { wrapper: createWrapper() });

    const overlay = findNode(screen.toJSON(), (n) => n.props.testID === 'home-overlay') as Json;
    const ids: string[] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n === 'string') return;
      const node = n as Json;
      const id = node.props?.testID;
      if (id === 'open-route' || id === 'open-points-list' || id === 'open-profile') ids.push(id);
      childNodes(node).forEach(walk);
    };
    walk(overlay);
    expect(ids).toEqual(['open-route', 'open-points-list', 'open-profile']);
    const button = screen.getByTestId('open-route');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe(tr.route.entry.whereA11y);
    expect(button.props.accessibilityHint).toBe(tr.route.entry.whereHint);
    await fireEvent.press(button);
    expect(mockPush).toHaveBeenCalledWith('/route/destination');
  });
});

describe('HomeScreen büyük yazı ve kart sırası (O1)', () => {
  const original = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: original, screen: Dimensions.get('screen') }));

  const maxHeightOf = () => {
    const scroll = findNode(screen.toJSON(), (n) => n.props.testID === 'home-overlay');
    const inner = findNode(
      childNodes(scroll as Json),
      (n) => (n.props.style as { maxHeight?: number } | undefined)?.maxHeight !== undefined,
    ) as Json;
    return (inner.props.style as { maxHeight: number }).maxHeight;
  };

  it.each([
    { width: 402, height: 874, top: 62, bottom: 34, max: 538 },
    { width: 375, height: 667, top: 20, bottom: 0, max: 407 },
    // Çok kısa ekranda eski oran alt sınırdır.
    { width: 320, height: 400, top: 20, bottom: 0, max: 160 },
  ])(
    '$width x $height: normal yazıda üst alan harita denetimlerine yer bırakacak kadar ($max pt)',
    async ({ width, height, top, bottom, max }) => {
      Dimensions.set({ window: { ...original, width, height, fontScale: 1 } });
      await render(
        <SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>
          <HomeScreen />
        </SafeAreaInsetsContext.Provider>,
        { wrapper: createWrapper() },
      );
      expect(maxHeightOf()).toBeCloseTo(max);
    },
  );

  it.each([
    // Uzun ekran: normal yazı sınırı 0,6'dan büyüktür, o kalır.
    { width: 402, height: 874, top: 62, bottom: 34, max: 538 },
    // Kısa ekran: 0,6 daha büyüktür.
    { width: 375, height: 667, top: 20, bottom: 0, max: 407 },
    { width: 320, height: 568, top: 20, bottom: 0, max: 340.8 },
  ])(
    'büyük yazıda $width x $height üst alan sınırı $max pt',
    async ({ width, height, top, bottom, max }) => {
      Dimensions.set({ window: { ...original, width, height, fontScale: 2 } });
      await render(
        <SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>
          <HomeScreen />
        </SafeAreaInsetsContext.Provider>,
        { wrapper: createWrapper() },
      );
      expect(maxHeightOf()).toBeCloseTo(max);
    },
  );

  it.each([
    [1, { flex: 1 }],
    [1.235, { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' }],
    [2, { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' }],
  ])(
    'yazı ölçeği %s: düğme sırası sabit, eşik üstünde düğmeler doğal genişlikte sarılır',
    async (fontScale, cellStyle) => {
      Dimensions.set({ window: { ...original, width: 375, height: 667, fontScale } });
      await render(<HomeScreen />, { wrapper: createWrapper() });

      const ids = ['open-route', 'open-points-list', 'open-add-point', 'open-profile', 'open-auth'];
      const order: string[] = [];
      const walk = (n: unknown) => {
        if (!n || typeof n === 'string') return;
        const node = n as Json;
        const id = node.props?.testID as string;
        if (ids.includes(id)) order.push(id);
        childNodes(node).forEach(walk);
      };
      walk(screen.toJSON());
      expect(order).toEqual(ids);
      for (const testID of ['home-actions-points', 'home-actions-account']) {
        const row = screen.getByTestId(testID);
        expect(row.props.pointerEvents).toBe('box-none');
        expect(StyleSheet.flatten(row.props.style)).toMatchObject({
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
        });
        for (const cell of row.children) {
          if (typeof cell === 'string') continue;
          expect(cell.props.pointerEvents).toBe('box-none');
          expect(StyleSheet.flatten(cell.props.style)).toEqual(cellStyle);
        }
      }
      // Yüzde genişlik doğal genişliği bozardı; düğme hücresine yayılır.
      for (const id of ids.slice(1)) {
        expect(StyleSheet.flatten(screen.getByTestId(id).props.style).width).toBeUndefined();
      }
    },
  );

  it('hata kartı düğmelerden önce gelir', async () => {
    fetchPoints.mockRejectedValue(new Error('x'));
    await render(<HomeScreen />, { wrapper: createWrapper() });
    await screen.findByTestId('map-points-error');

    const order: string[] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n === 'string') return;
      const node = n as Json;
      const id = node.props?.testID;
      if (id === 'map-points-error' || id === 'open-route') order.push(id as string);
      childNodes(node).forEach(walk);
    };
    walk(findNode(screen.toJSON(), (n) => n.props.testID === 'home-overlay'));
    expect(order).toEqual(['map-points-error', 'open-route']);
  });
});
