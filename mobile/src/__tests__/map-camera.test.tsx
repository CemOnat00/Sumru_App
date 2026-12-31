import { act, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { Dimensions, StyleSheet, Text } from 'react-native';

import { SumruMap, type MapMarkerData, type SumruMapHandle } from '@/components/map';
import { clampPadding, regionContains, withMinSpan } from '@/components/map/camera';
import { groupMarkers } from '@/components/map/group-markers';
import { MARKER_GROUP_DISTANCE_M } from '@/config/map-markers';
import tr from '@/i18n/locales/tr.json';
import { mapMock } from '@/test/map-mock';
import { colors } from '@/theme/tokens';

// Not: react-native-maps taklittir; anchor kaydırması, zIndex ve sığdırmanın cihazdaki görünümü
// doğrulanmadı.

const HIDDEN = { includeHiddenElements: true };
// 0,00001° enlem yaklaşık 1,1 m.
const point = (id: string, latSteps: number): MapMarkerData => ({
  id,
  coordinate: { latitude: 1 + latSteps * 0.00001, longitude: 2 },
  title: id,
  kind: id === 'wc' ? 'accessible_wc' : 'ramp',
});

const mapView = () => screen.getByTestId('mock-map-view');
const markerById = (label: string) =>
  screen.getAllByTestId('mock-marker').find((m) => m.props.accessibilityLabel.endsWith(label))!;
const layout = (width: number, height: number) => ({
  nativeEvent: { layout: { x: 0, y: 0, width, height } },
});
const ready = () =>
  act(async () => {
    mapView().props.onMapReady();
  });
const bounds = (lat: number, lng: number) => ({
  northEast: { latitude: lat + 0.01, longitude: lng + 0.01 },
  southWest: { latitude: lat - 0.01, longitude: lng - 0.01 },
});
const START = { latitude: 40, longitude: 30, latitudeDelta: 0.02, longitudeDelta: 0.02 };

describe('groupMarkers', () => {
  it('yakın noktaları zincirleme gruplar, sıra id ile sabittir, uzak nokta gruplanmaz', () => {
    // c-a 3,3 m, a-b 3,3 m, c-b 6,7 m: zincirle tek grup.
    const slots = groupMarkers(
      [point('c', 0), point('a', 3), point('b', 6), point('z', 100)],
      MARKER_GROUP_DISTANCE_M,
    );

    expect([...slots].sort()).toEqual([
      ['a', { index: 0, size: 3 }],
      ['b', { index: 1, size: 3 }],
      ['c', { index: 2, size: 3 }],
    ]);
  });

  it('eşikten uzak iki nokta gruplanmaz', () => {
    expect(groupMarkers([point('a', 0), point('b', 6)], MARKER_GROUP_DISTANCE_M).size).toBe(0);
  });
});

describe('gruplanan işaretçiler', () => {
  it('koordinat değişmeden yan yana dizilir, genişlikleri eşittir ve yazı ölçeğiyle büyür', async () => {
    const original = Dimensions.get('window');
    await act(async () => {
      Dimensions.set({ window: { ...original, fontScale: 1 } });
    });
    const markers = [point('wc', 0), point('ramp', 1), point('far', 100)];
    await render(<SumruMap accessibilityLabel="harita" markers={markers} />);

    expect(markerById('ramp').props.anchor).toEqual({ x: 1, y: 0.5 });
    expect(markerById('wc').props.anchor).toEqual({ x: 0, y: 0.5 });
    expect(markerById('far').props.anchor).toEqual({ x: 0.5, y: 0.5 });
    expect(markerById('wc').props.coordinate).toEqual(markers[0].coordinate);
    const widths = () =>
      screen
        .getAllByTestId(/^point-marker-/, HIDDEN)
        .map((v) => StyleSheet.flatten(v.props.style).width);
    expect(widths()).toEqual([80, 80, undefined]);

    await act(async () => {
      Dimensions.set({ window: { ...original, fontScale: 2 } });
    });
    expect(widths()).toEqual([140, 140, undefined]);
    await act(async () => {
      Dimensions.set({ window: original });
    });
  });

  it('odaklanan nokta diğerlerinin üstünde çizilir', async () => {
    await render(
      <SumruMap
        accessibilityLabel="harita"
        markers={[point('wc', 0), point('ramp', 1)]}
        focusedMarkerId="ramp"
      />,
    );

    const selected = markerById('ramp, seçili nokta');
    expect(selected.props.zIndex).toBeGreaterThan(markerById('wc').props.zIndex);
  });

  it('seçili nokta koyu dış çerçeveyle çizilir; merkez kaymaz, diğerlerinde çerçeve yoktur', async () => {
    await render(
      <SumruMap
        accessibilityLabel="harita"
        markers={[point('wc', 0), point('far', 100)]}
        focusedMarkerId="wc"
      />,
    );

    const frames = screen.getAllByTestId('point-marker-selected', HIDDEN);
    expect(frames).toHaveLength(1);
    const style = StyleSheet.flatten(frames[0].props.style);
    expect(style.borderWidth).toBeGreaterThanOrEqual(4);
    expect(style.borderColor).toBe(colors.border.strong);
    expect(markerById('wc, seçili nokta').props.anchor).toEqual({ x: 0.5, y: 0.5 });
  });

  it('satırda en çok 3 işaretçi; fazlası alt satıra, satır 320 pt ekrana sığar', async () => {
    const original = Dimensions.get('window');
    await act(async () => {
      Dimensions.set({ window: { ...original, width: 320, fontScale: 2 } });
    });
    const ids = ['a', 'b', 'c', 'd', 'e'];
    await render(
      <SumruMap accessibilityLabel="harita" markers={ids.map((id, i) => point(id, i))} />,
    );

    expect(ids.map((id) => markerById(id).props.anchor)).toEqual([
      { x: 1.5, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: -0.5, y: 0.5 },
      { x: 1, y: -0.5 },
      { x: 0, y: -0.5 },
    ]);
    const width = StyleSheet.flatten(screen.getAllByTestId(/^point-marker-/, HIDDEN)[0].props.style)
      .width as number;
    expect(width * 3).toBeLessThanOrEqual(320);
    await act(async () => {
      Dimensions.set({ window: original });
    });
  });
});

describe('harita açıklaması', () => {
  it('etiketli, dokunuşu geçiren, görünür metinsiz ve yer kaplamayan bir öğedir', async () => {
    await render(<SumruMap accessibilityLabel="açıklama" />);

    const label = screen.getByTestId('map-label');
    expect(label.props.accessibilityLabel).toBe('açıklama');
    expect(label.props.pointerEvents).toBe('none');
    expect(screen.queryByText('açıklama')).toBeNull();
    const style = StyleSheet.flatten(label.props.style);
    expect(style).toMatchObject({ position: 'absolute', left: 0, right: 0, top: 0 });
    expect(style.height).toBeGreaterThanOrEqual(24);
    expect(style.backgroundColor).toBeUndefined();
  });

  it('haritanın üst kenarında (mapPadding.top altında) ve haritadan önce durur', async () => {
    await render(<SumruMap accessibilityLabel="açıklama" mapPadding={{ top: 120 }} />);

    const label = screen.getByTestId('map-label');
    expect(StyleSheet.flatten(label.props.style).top).toBe(120);
    expect(StyleSheet.flatten(label.props.style).bottom).toBeUndefined();
    const siblings = label.parent!.children.map((c) =>
      typeof c === 'string' ? c : c.props.testID,
    );
    expect(siblings.indexOf('map-label')).toBeLessThan(siblings.indexOf('mock-map-view'));
  });
});

describe('atıf', () => {
  it('harita ekranın altına değmiyorsa güvenli alan payı almaz; sol altta logoya yer bırakır', async () => {
    const { rerender } = await render(<SumruMap accessibilityLabel="harita" />);
    expect(screen.getByTestId('map-bottom-area').props.edges).toEqual({
      bottom: 'additive',
      top: 'off',
      left: 'off',
      right: 'off',
    });
    const attribution = StyleSheet.flatten(screen.getByText(tr.map.attribution).props.style);
    expect(attribution.alignSelf).toBe('flex-end');
    expect(attribution.marginLeft).toBeGreaterThanOrEqual(80);
    const scale = () => screen.getByText(tr.map.attribution).props.maxFontSizeMultiplier;
    expect(scale()).toBe(2);

    await rerender(<SumruMap accessibilityLabel="harita" atScreenBottom={false} />);
    expect(scale()).toBe(1.5);
    expect(screen.getByTestId('map-bottom-area').props.edges).toEqual({
      bottom: 'off',
      top: 'off',
      left: 'off',
      right: 'off',
    });
  });
});

const ROUTE = {
  coordinates: [
    { latitude: 1, longitude: 2 },
    { latitude: 3, longitude: 4 },
  ],
  startLabel: 'a',
  endLabel: 'b',
};
// Alt alan 100 pt, atıf alanı 56. pt'den başlar: altta 44 pt dolu; üstü denetimlerdir.
const measure = (mapHeight: number) =>
  act(async () => {
    screen.getByTestId('map-bottom-area').props.onLayout(layout(400, 100));
    screen
      .getByTestId('map-info-area')
      .props.onLayout({ nativeEvent: { layout: { x: 0, y: 56, width: 400, height: 36 } } });
    mapView().parent!.props.onLayout(layout(400, mapHeight));
  });
const lastPadding = () => mapMock.fitToCoordinates.mock.lastCall![1].edgePadding;

describe('sığdırma kenar boşluğu', () => {
  const renderRoute = async (mapHeight: number) => {
    await render(
      <SumruMap accessibilityLabel="harita" routeLine={ROUTE}>
        <Text>denetim</Text>
      </SumruMap>,
    );
    await measure(mapHeight);
    await ready();
    return lastPadding();
  };

  it('altta yalnızca atıf alanı, sağda denetim genişliği eklenir (düğme yüksekliği girmez)', async () => {
    expect(await renderRoute(800)).toEqual({ top: 56, left: 56, right: 104, bottom: 100 });
  });

  it.each([
    [431, 52, 96],
    [277, 33, 77],
    [160, 18, 61],
  ])('%i pt haritada rotaya alanın en az yarısı kalır', async (height, top, bottom) => {
    const p = await renderRoute(height);

    expect({ top: p.top, bottom: p.bottom }).toEqual({ top, bottom });
    expect(height - p.top - p.bottom).toBeGreaterThanOrEqual(height / 2);
  });

  // 402 pt genişlik, denetimli harita: verilen noktalara sığdırmanın yan boşlukları.
  const fitSides = async (coordinates: readonly [number, number][]) => {
    const original = Dimensions.get('window');
    await act(async () => {
      Dimensions.set({ window: { ...original, width: 402, fontScale: 1 } });
    });
    const ref = createRef<SumruMapHandle>();
    const markers: MapMarkerData[] = coordinates.map(([latitude, longitude], i) => ({
      id: `p${i}`,
      coordinate: { latitude, longitude },
      kind: 'ramp',
    }));
    await render(
      <SumruMap ref={ref} accessibilityLabel="harita" markers={markers}>
        <Text>denetim</Text>
      </SumruMap>,
    );
    await act(async () => {
      mapView().parent!.props.onLayout(layout(402, 800));
    });
    await ready();
    await act(async () =>
      ref.current!.fitTo(
        markers.map((m) => m.coordinate),
        { minDelta: 0.004 },
      ),
    );
    await act(async () => {
      Dimensions.set({ window: original });
    });
    const { left, right } = lastPadding();
    return { left, right };
  };
  const F_GATE: [number, number][] = [
    [40.9925655, 39.7717132],
    [40.9925559, 39.7716939],
  ];
  const C_GATE: [number, number] = [40.9952572, 39.7766972];
  const D_GATE: [number, number] = [40.9919523, 39.7764759];
  const EEM: [number, number] = [40.9937, 39.7745];
  // İkili grubun her üyesi 80 pt; satır koordinata ortalı olduğu için sola taşma 80 pt.
  const PAIR_OVERHANG = 80;

  it('canlı veri: batıdaki ikili tümüyle ekranda, yan boşluk toplamı en çok 201 pt', async () => {
    const { left, right } = await fitSides([...F_GATE, C_GATE, D_GATE, EEM]);

    expect(left - PAIR_OVERHANG).toBeGreaterThanOrEqual(0);
    expect(left + right).toBeLessThanOrEqual(201);
  });

  it('ek pay yalnızca grubun olduğu uca verilir', async () => {
    // Doğu ucu tekil: sağ boşluk eskisi gibi taban + denetim.
    expect(await fitSides([C_GATE, D_GATE])).toEqual({ left: 56, right: 104 });
    // Grup ortada: iki uç da etkilenmez.
    expect(await fitSides([[40.99, 39.77], ...F_GATE, C_GATE])).toEqual({ left: 56, right: 104 });
  });

  it('mapPadding kullanılabilir alandan düşülür', () => {
    const p = clampPadding(
      { top: 56, right: 56, bottom: 156, left: 56 },
      { width: 400, height: 600 },
      { top: 400, right: 0, bottom: 0, left: 0 },
    );
    expect(p.top + p.bottom).toBeLessThanOrEqual(100);
  });
});

describe('harita boyutu değişince', () => {
  const resize = (height: number) =>
    act(async () => {
      mapView().parent!.props.onLayout(layout(400, height));
    });
  const region = { latitude: 2, longitude: 3, latitudeDelta: 1, longitudeDelta: 1 };
  const renderFitted = async () => {
    const ref = createRef<SumruMapHandle>();
    await render(<SumruMap ref={ref} accessibilityLabel="harita" routeLine={ROUTE} />);
    await measure(431);
    await ready();
    mapMock.fitToCoordinates.mockClear();
    return ref;
  };

  it('rota yeni boyutla animasyonsuz yeniden sığdırılır; aynı boyut tekrar sığdırmaz', async () => {
    await renderFitted();

    await resize(277);
    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1);
    expect(mapMock.fitToCoordinates.mock.lastCall![0]).toEqual(ROUTE.coordinates);
    expect(mapMock.fitToCoordinates.mock.lastCall![1].animated).toBe(false);
    expect(lastPadding().top).toBe(33);

    await resize(277);
    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1);
  });

  it('fitTo ile yapılan sığdırma da yeniden uygulanır', async () => {
    const ref = createRef<SumruMapHandle>();
    await render(<SumruMap ref={ref} accessibilityLabel="harita" />);
    await measure(431);
    await ready();
    await act(async () => ref.current!.fitTo([ROUTE.coordinates[0]], { minDelta: 0.004 }));
    mapMock.fitToCoordinates.mockClear();

    await resize(277);

    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'parmak hareketi başlayınca',
      () => mapView().props.onRegionChangeStart(region, { isGesture: true }),
    ],
    [
      'parmak hareketi bitince',
      () => mapView().props.onRegionChangeComplete(region, { isGesture: true }),
    ],
  ])('%s yeniden sığdırmaz', async (_name, gesture) => {
    await renderFitted();
    await act(async () => gesture());

    await resize(277);

    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
  });

  it.each([
    ['yakınlaştırma', (h: SumruMapHandle) => h.zoomIn()],
    ['uzaklaştırma', (h: SumruMapHandle) => h.zoomOut()],
    ['animateTo', (h: SumruMapHandle) => h.animateTo(ROUTE.coordinates[0])],
  ])('%s sonrası yeniden sığdırmaz', async (_name, use) => {
    const ref = await renderFitted();
    await act(async () => use(ref.current!));

    await resize(277);

    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
  });

  it('programlı bölge olayı yeniden sığdırmayı iptal etmez', async () => {
    await renderFitted();
    await act(async () => {
      mapView().props.onRegionChangeStart(region, { isGesture: false });
      mapView().props.onRegionChangeComplete(region, { isGesture: false });
    });

    await resize(277);

    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1);
  });
});

describe('başlangıç kamerası koruması', () => {
  it('görünür alan başlangıç merkezini içermiyorsa yeniden uygular ve yanlış bölgeyi bildirmez', async () => {
    mapMock.getMapBoundaries.mockResolvedValue(bounds(50.25, -1.82));
    const onRegionChange = jest.fn();
    await render(
      <SumruMap
        accessibilityLabel="harita"
        initialRegion={START}
        onRegionChange={onRegionChange}
      />,
    );
    // Hazır olmadan gelen bölge olayı da bildirilmez.
    await act(async () => {
      mapView().props.onRegionChangeComplete({ ...START, latitude: 50.25 });
    });
    await ready();

    expect(onRegionChange).not.toHaveBeenCalled();
    expect(mapMock.animateToRegion).toHaveBeenCalledWith(START, 0);
  });

  it('başlangıç merkezi görünürse kamera oynatılmaz', async () => {
    mapMock.getMapBoundaries.mockResolvedValue(bounds(40, 30));
    const onRegionChange = jest.fn();
    await render(
      <SumruMap
        accessibilityLabel="harita"
        initialRegion={START}
        onRegionChange={onRegionChange}
      />,
    );
    await ready();

    expect(mapMock.animateToRegion).not.toHaveBeenCalled();
    expect(onRegionChange).toHaveBeenCalledTimes(1);
  });

  it('sonradan değişen initialRegion prop u yok sayılır; bekleyen hedef korunur', async () => {
    mapMock.getMapBoundaries.mockResolvedValue(bounds(50.25, -1.82));
    const ref = createRef<SumruMapHandle>();
    const { rerender } = await render(
      <SumruMap ref={ref} accessibilityLabel="harita" initialRegion={START} />,
    );
    await rerender(
      <SumruMap ref={ref} accessibilityLabel="harita" initialRegion={{ ...START, latitude: 10 }} />,
    );
    ref.current!.animateTo({ latitude: 41, longitude: 31 });
    await ready();

    expect(mapView().props.initialRegion).toEqual(START);
    expect(mapMock.animateToRegion.mock.calls.map((c) => c[0].latitude)).toEqual([40, 41]);
  });

  const renderGuarded = async () => {
    const ref = createRef<SumruMapHandle>();
    const onRegionChange = jest.fn();
    await render(
      <SumruMap
        ref={ref}
        accessibilityLabel="harita"
        initialRegion={START}
        onRegionChange={onRegionChange}
      />,
    );
    return { ref, onRegionChange };
  };
  const moved = { ...START, latitude: 40.005 };

  it('onMapReady hiç gelmese de parmak hareketi iletilir', async () => {
    const { ref, onRegionChange } = await renderGuarded();
    ref.current!.fitTo(ROUTE.coordinates, { minDelta: 0.004 });

    await act(async () => mapView().props.onRegionChangeComplete(moved, { isGesture: true }));

    expect(onRegionChange).toHaveBeenCalledWith(moved);
    await ready();
    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
  });

  it('harita zaman aşımından sonra hazır olursa ilk sığdırma yine uygulanır', async () => {
    jest.useFakeTimers();
    const { ref } = await renderGuarded();
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    await act(async () => ref.current!.fitTo(ROUTE.coordinates, { minDelta: 0.004 }));
    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();

    await ready();

    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('getMapBoundaries sonuçlanmasa da parmak hareketi iletilir', async () => {
    mapMock.getMapBoundaries.mockReturnValue(new Promise(() => {}));
    const { onRegionChange } = await renderGuarded();
    await ready();

    await act(async () => mapView().props.onRegionChangeComplete(moved, { isGesture: true }));

    expect(onRegionChange).toHaveBeenCalledWith(moved);
  });

  it('zaman aşımından sonra olaylar iletilir', async () => {
    jest.useFakeTimers();
    const { onRegionChange } = await renderGuarded();
    await act(async () => mapView().props.onRegionChangeComplete(moved));
    expect(onRegionChange).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    await act(async () => mapView().props.onRegionChangeComplete(moved));

    expect(onRegionChange).toHaveBeenCalledWith(moved);
    jest.useRealTimers();
  });

  it.each([
    ['animateTo', (h: SumruMapHandle) => h.animateTo({ latitude: 41, longitude: 31 })],
    ['yakınlaştırma', (h: SumruMapHandle) => h.zoomIn()],
  ])('okuma sürerken %s çağrıldıysa başlangıç bölgesi geri uygulanmaz', async (_name, use) => {
    let resolve!: (b: ReturnType<typeof bounds>) => void;
    mapMock.getMapBoundaries.mockReturnValue(new Promise((r) => (resolve = r)));
    const { ref, onRegionChange } = await renderGuarded();
    await ready();
    await act(async () => use(ref.current!));

    await act(async () => resolve(bounds(50.25, -1.82)));

    expect(mapMock.animateToRegion).toHaveBeenCalledTimes(1);
    expect(mapMock.animateToRegion.mock.calls[0][0]).not.toEqual(START);
    expect(onRegionChange).not.toHaveBeenCalled();
  });

  it('regionContains 180. boylamı geçen görünümde de doğru', () => {
    const r = { latitude: 0, longitude: 179.99, latitudeDelta: 1, longitudeDelta: 1 };
    expect(regionContains(r, { latitude: 0, longitude: -179.9 })).toBe(true);
    expect(regionContains(r, { latitude: 0, longitude: 0 })).toBe(false);
  });
});

describe('fitTo', () => {
  it('tek noktada en dar alanı korur ve animasyonsuz sığdırır', async () => {
    const ref = createRef<SumruMapHandle>();
    await render(<SumruMap ref={ref} accessibilityLabel="harita" />);
    ref.current!.fitTo([{ latitude: 1, longitude: 2 }], { minDelta: 0.004 });
    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
    await ready();

    const [coords, options] = mapMock.fitToCoordinates.mock.lastCall!;
    expect(options.animated).toBe(false);
    expect(coords).toEqual(withMinSpan([{ latitude: 1, longitude: 2 }], 0.004));
    const lats = coords.map((c: { latitude: number }) => c.latitude);
    expect(Math.max(...lats) - Math.min(...lats)).toBeCloseTo(0.004);
  });
});
