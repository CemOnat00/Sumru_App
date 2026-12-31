import { useEffect as mockUseEffect } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';

import { focusNode } from '@/a11y/focus';
import BuildingInfoScreen from '@/app/building/[code]';
import tr from '@/i18n/locales/tr.json';
import { fetchPointsInBbox } from '@/points/api';
import { PointsApiError } from '@/points/errors';
import type { BboxPointRow } from '@/points/types';
import { RouteApiError } from '@/route/errors';
import places from '@/route/fixtures/places.json';
import { fetchPlaces, type PlacesData, toDestinations } from '@/route/places';
import { placeToParams } from '@/route/params';
import { createWrapper } from '@/test/query-wrapper';

const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => mockParams,
  useNavigation: () => ({ getState: () => ({ index: 0, routes: [{ name: 'building/[code]' }] }) }),
  useFocusEffect: (cb: () => void) => mockUseEffect(cb, [cb]),
}));
// useFocusOnMount modül içinden focusNode çağırır; taklit odağı gözlenebilir kılmak için onu da yazar.
jest.mock('@/a11y/focus', () => {
  const { useEffect, useRef } = jest.requireActual<typeof import('react')>('react');
  const focus = jest.fn();
  return {
    FOCUS_DELAY_MS: 0,
    focusNode: focus,
    useFocusOnMount: (enabled = true) => {
      const ref = useRef(null);
      useEffect(() => {
        if (enabled) focus(ref.current);
      }, [enabled]);
      return ref;
    },
  };
});
jest.mock('@/route/places', () => ({
  ...jest.requireActual<typeof import('@/route/places')>('@/route/places'),
  fetchPlaces: jest.fn(),
}));
jest.mock('@/points/api', () => ({
  ...jest.requireActual<typeof import('@/points/api')>('@/points/api'),
  fetchPointsInBbox: jest.fn(),
}));

const placesMock = jest.mocked(fetchPlaces);
const pointsMock = jest.mocked(fetchPointsInBbox);
const data = () => JSON.parse(JSON.stringify(places)) as PlacesData;
const eem = places.buildings.find((b) => b.code === 'KTU-EEMBM')!;
const own = places.entrances.filter((e) => e.building_id === eem.id);
const northWest = own.find((e) => e.label.includes('Kuzeybatı'))!;

const point = (
  type: 'elevator' | 'accessible_wc',
  description: string,
  extra: Partial<BboxPointRow> = {},
) =>
  ({
    id: `${type}-${description}`,
    type,
    status: 'approved',
    lat: northWest.lat - 0.00004,
    lng: northWest.lng,
    description,
    ...extra,
  }) as BboxPointRow;
const ELEVATOR = point('elevator', 'Zemin ve 1. kat; kapı 89 cm.');
const WC = point('accessible_wc', 'Zemin kat, kapı 103,5 cm.');

const titles = () => screen.getAllByTestId('entrance-title').map((n) => n.props.children as string);
const focused = () =>
  jest
    .mocked(focusNode)
    .mock.calls.map(([n]) => (n as { props?: { children?: unknown } } | null)?.props?.children);
const open = async () => {
  await render(<BuildingInfoScreen />, { wrapper: createWrapper() });
  await screen.findByText(eem.name);
};

const original = Dimensions.get('window');
const setFontScale = (fontScale: number) =>
  Dimensions.set({ window: { ...original, fontScale }, screen: { ...original, fontScale } });

beforeEach(async () => {
  delete process.env.EXPO_PUBLIC_DATA_SOURCE;
  await act(async () => setFontScale(1));
  mockParams = { code: 'KTU-EEMBM' };
  mockPush.mockClear();
  jest.mocked(focusNode).mockClear();
  placesMock.mockReset();
  placesMock.mockImplementation(async () => data());
  pointsMock.mockReset();
  pointsMock.mockResolvedValue([ELEVATOR, WC]);
});

afterEach(() => jest.restoreAllMocks());
afterAll(() => setFontScale(original.fontScale));

describe('bina bilgi sayfası', () => {
  it('başlık, bina adı ve basamaksız yol uyarısı', async () => {
    await open();

    expect(screen.getByText(tr.buildingInfo.title)).toBeTruthy();
    expect(screen.getByText(eem.name).props.accessibilityRole).toBe('header');
    expect(screen.getByLabelText(`Uyarı: ${tr.route.noAccessibleEntranceInfo}`)).toBeTruthy();
  });

  it('erişilebilir giriş varsa uyarı yok', async () => {
    const d = data();
    d.entrances.find((e) => e.id === northWest.id)!.is_accessible = true;
    placesMock.mockResolvedValue(d);
    await open();

    expect(screen.queryByText(tr.route.noAccessibleEntranceInfo)).toBeNull();
  });

  it('sıra: açıklaması asansöre en yakın diyen giriş, ana giriş, ada göre; ilk 3 kart, düğme hepsini açar', async () => {
    await open();

    expect(titles()).toEqual([
      'EEM/BM Kuzeybatı Girişi (Zemin Kat)',
      'EEM/BM Ana Giriş (Zemin Kat)',
      'EEM/BM Batı Girişi (1. Kat)',
    ]);
    expect(screen.getAllByTestId('entrance-title')[0].props.accessibilityRole).toBe('header');
    const toggle = screen.getByTestId('entrances-toggle');
    expect(toggle.props.accessibilityLabel).toBe('Tüm girişler (6)');
    expect(toggle.props.accessibilityState.expanded).toBe(false);
    jest.mocked(focusNode).mockClear();

    await fireEvent.press(toggle);

    expect(titles().slice(3)).toEqual([
      'EEM/BM Güneydoğu Girişi (D Kapısı Tarafı)',
      'EEM/BM İkincil Giriş (1. Kat)',
      'EEM/BM Yan Giriş (-1. Kat)',
    ]);
    expect(screen.getByTestId('entrances-toggle').props.accessibilityState.expanded).toBe(true);
    expect(screen.getByTestId('entrances-toggle').props.accessibilityLabel).toBe(
      tr.buildingInfo.fewerEntrances,
    );
    // Test ağacında düğüm örneği: odak verilenler arasında 4. kartın başlığı olmalı.
    await waitFor(() => expect(focused()).toContain('EEM/BM Güneydoğu Girişi (D Kapısı Tarafı)'));
  });

  it('etiket/değer satırı tek öğe; uyarı satırı "Uyarı:" ile; ikon okunmaz', async () => {
    await open();

    const card = within(screen.getByTestId(`entrance-card-${northWest.id}`));
    const row = card.getByLabelText('Basamak: Kapıda yok');
    expect(row.props.accessible).toBe(true);
    expect(
      card.getByLabelText(
        'Uyarı: Kapıya gelen yollar merdivenli, yanlarındaki rampalar çok dik (%23–%53).',
      ),
    ).toBeTruthy();
    expect(card.queryByTestId('icon-warning')).toBeNull();
    expect(card.getByTestId('icon-warning', { includeHiddenElements: true })).toBeTruthy();
  });

  it('sahadaki koordinatlar: bölümler dolu; "asansöre en yakın" açıklamadan, ana girişte yok', async () => {
    pointsMock.mockResolvedValue([
      { ...ELEVATOR, lat: 40.9927915, lng: 39.7752843 },
      { ...WC, lat: 40.9931254, lng: 39.774888 },
    ]);
    await open();

    expect(screen.getByText(ELEVATOR.description)).toBeTruthy();
    expect(screen.getByText(WC.description)).toBeTruthy();
    // Kuş uçuşu en yakın giriş Ana Giriş olsa da sıra ve yazı saha açıklamasından gelir.
    expect(titles().slice(0, 2)).toEqual([northWest.label, 'EEM/BM Ana Giriş (Zemin Kat)']);
    expect(screen.getAllByText(/Asansöre en yakın giriş/)).toHaveLength(1);
    expect(
      within(screen.getByTestId(`entrance-card-${northWest.id}`)).getByText(
        'Asansöre en yakın giriş.',
      ),
    ).toBeTruthy();
  });

  it('boş açıklama', async () => {
    const d = data();
    d.entrances.find((e) => e.id === own.find((o) => o.is_main)!.id)!.description = null;
    placesMock.mockResolvedValue(d);
    await open();

    expect(screen.getByText(tr.buildingInfo.noDetails)).toBeTruthy();
  });

  it('asansör ve WC açıklamaları; pending gösterilmez', async () => {
    pointsMock.mockResolvedValue([
      ELEVATOR,
      WC,
      point('accessible_wc', 'Bekleyen WC', { status: 'pending' }),
    ]);
    await open();

    expect(screen.getByText(ELEVATOR.description)).toBeTruthy();
    expect(screen.getByText(WC.description)).toBeTruthy();
    expect(screen.queryByText('Bekleyen WC')).toBeNull();
  });

  it('kayıt yok', async () => {
    pointsMock.mockResolvedValue([]);
    await open();

    expect(screen.getByText(tr.buildingInfo.noElevator)).toBeTruthy();
    expect(screen.getByText(tr.buildingInfo.noWc)).toBeTruthy();
  });

  it('nokta sorgusu hatası: tek uyarı ve tek düğme; "kayıt yok" yazılmaz', async () => {
    pointsMock.mockRejectedValue(new PointsApiError('errors.network'));
    await open();

    expect(titles()).toHaveLength(3);
    expect(screen.getAllByText(tr.buildingInfo.pointsError)).toHaveLength(1);
    expect(screen.getAllByText(tr.common.retry)).toHaveLength(1);
    expect(screen.queryByText(tr.buildingInfo.noElevator)).toBeNull();
    expect(screen.queryByText(tr.buildingInfo.noWc)).toBeNull();
  });

  it('tekrar dene: düğme meşgul kalır, yine hata duyurulur, başarıda odak "Asansör"de', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    const errors = () =>
      announce.mock.calls.filter(([m]) => m === tr.buildingInfo.pointsError).length;
    pointsMock.mockRejectedValueOnce(new PointsApiError('errors.network'));
    await open();
    await waitFor(() => expect(errors()).toBe(1));

    let fail!: (e: Error) => void;
    pointsMock.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await fireEvent.press(screen.getByTestId('points-retry'));
    await waitFor(() =>
      expect(screen.getByTestId('points-retry').props.accessibilityState.busy).toBe(true),
    );
    expect(screen.getByText(tr.buildingInfo.pointsLoading)).toBeTruthy();
    expect(screen.queryByText(tr.buildingInfo.noElevator)).toBeNull();

    await act(async () => fail(new PointsApiError('errors.network')));
    expect(await screen.findByText(tr.buildingInfo.pointsError)).toBeTruthy();
    await waitFor(() => expect(errors()).toBe(2));
    expect(focused()).not.toContain(tr.buildingInfo.elevator);

    await fireEvent.press(screen.getByTestId('points-retry'));
    expect(await screen.findByText(ELEVATOR.description)).toBeTruthy();
    expect(screen.queryByTestId('points-retry')).toBeNull();
    await waitFor(() => expect(focused()).toContain(tr.buildingInfo.elevator));
  });

  it('erişilebilir giriş en üstte; ikon ve metinle belirtilir', async () => {
    const d = data();
    const side = d.entrances.find((e) => e.label.includes('Yan Giriş'))!;
    side.is_accessible = true;
    placesMock.mockResolvedValue(d);
    await open();

    expect(titles().slice(0, 3)).toEqual([
      side.label,
      'EEM/BM Kuzeybatı Girişi (Zemin Kat)',
      'EEM/BM Ana Giriş (Zemin Kat)',
    ]);
    expect(screen.getAllByText(tr.route.kind.entranceAccessible)).toHaveLength(1);
    const card = within(screen.getByTestId(`entrance-card-${side.id}`));
    expect(card.getByLabelText(tr.route.kind.entranceAccessible)).toBeTruthy();
    expect(card.getByTestId('icon-accessible', { includeHiddenElements: true })).toBeTruthy();
  });

  it('ilk yükleme: aynı durum bölgesi "yüklendi" duyurur, görünür ek metin yok', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    let release!: () => void;
    placesMock.mockReturnValue(new Promise((r) => (release = () => r(data()))));
    await render(<BuildingInfoScreen />, { wrapper: createWrapper() });

    const region = screen.getByTestId('building-status');
    expect(region.props.children).toBe(tr.buildingInfo.loading);
    await act(async () => release());

    await screen.findByText(eem.name);
    expect(screen.getByTestId('building-status').props.children).toBe(tr.buildingInfo.loaded);
    expect(StyleSheet.flatten(region.props.style).color).toBe('transparent');
    await waitFor(() => expect(announce).toHaveBeenCalledWith(tr.buildingInfo.loaded));
  });

  it('yer sorgusu hatası: tekrar dene ile yüklenir', async () => {
    placesMock.mockRejectedValueOnce(new RouteApiError('route.error.generic'));
    await render(<BuildingInfoScreen />, { wrapper: createWrapper() });

    expect(await screen.findByText(tr.buildingInfo.loadError)).toBeTruthy();
    expect(screen.queryByTestId('building-route-here')).toBeNull();
    await fireEvent.press(screen.getByTestId('building-retry'));
    expect(await screen.findByText(eem.name)).toBeTruthy();
  });

  it('yükleniyor', async () => {
    placesMock.mockReturnValue(new Promise(() => {}));
    await render(<BuildingInfoScreen />, { wrapper: createWrapper() });

    expect(screen.getByText(tr.buildingInfo.loading)).toBeTruthy();
  });

  it.each([['KTU-YOK'], ['KTU-REK']])('desteklenmeyen kod %s', async (code) => {
    mockParams = { code };
    await render(<BuildingInfoScreen />, { wrapper: createWrapper() });

    expect(screen.getByText(tr.buildingInfo.unsupported)).toBeTruthy();
    expect(screen.queryByTestId('building-route-here')).toBeNull();
  });

  it('"Buraya rota": hedef listesindeki seçimle aynı parametreler', async () => {
    await open();

    const button = screen.getByTestId('building-route-here');
    expect(button.props.accessibilityLabel).toBe(tr.route.entry.toHere);
    await fireEvent.press(button);

    const place = toDestinations(data(), 'hareket_kisitli').find((p) => p.id === eem.id)!;
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/route/start',
      params: placeToParams(place, 'd'),
    });
  });

  it('%200 yazı: etiket ve değer alt alta, kesilme yok', async () => {
    await act(async () => setFontScale(2));
    await open();

    const row = screen.getAllByLabelText('Kat: Zemin kat')[0];
    expect(StyleSheet.flatten(row.props.style).flexDirection).toBe('column');
    const value = within(row).getByText('Zemin kat');
    expect(value.props.numberOfLines).toBeUndefined();
    expect(value.props.maxFontSizeMultiplier).toBe(2);
  });
});
