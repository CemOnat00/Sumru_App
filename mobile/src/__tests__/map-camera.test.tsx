import { act, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { Dimensions, StyleSheet, Text } from 'react-native';

import { SumruMap, type MapMarkerData, type SumruMapHandle } from '@/components/map';
import { clampPadding, regionContains, withMinSpan } from '@/components/map/camera';
import { groupMarkers } from '@/components/map/group-markers';
import { MARKER_GROUP_DISTANCE_M } from '@/config/map-markers';
import { mapMock } from '@/test/map-mock';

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
    expect(widths()).toEqual([96, 96, undefined]);

    await act(async () => {
      Dimensions.set({ window: { ...original, fontScale: 2 } });
    });
    expect(widths()).toEqual([144, 144, undefined]);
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

    expect(markerById('ramp').props.zIndex).toBeGreaterThan(markerById('wc').props.zIndex);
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
    expect(style).toMatchObject({ position: 'absolute', left: 0, right: 0 });
    expect(style.height).toBeGreaterThanOrEqual(24);
    expect(style.backgroundColor).toBeUndefined();
  });
});

describe('sığdırma kenar boşluğu', () => {
  const ROUTE = {
    coordinates: [
      { latitude: 1, longitude: 2 },
      { latitude: 3, longitude: 4 },
    ],
    startLabel: 'a',
    endLabel: 'b',
  };
  const renderRoute = async (mapHeight: number) => {
    await render(
      <SumruMap accessibilityLabel="harita" routeLine={ROUTE}>
        <Text>denetim</Text>
      </SumruMap>,
    );
    await act(async () => {
      screen.getByTestId('map-bottom-area').props.onLayout(layout(400, 100));
      mapView().parent!.props.onLayout(layout(400, mapHeight));
    });
    await ready();
    return mapMock.fitToCoordinates.mock.lastCall![1].edgePadding;
  };

  it('alt alanın yüksekliği alta, denetim genişliği sağa eklenir', async () => {
    expect(await renderRoute(800)).toEqual({ top: 56, left: 56, right: 104, bottom: 156 });
  });

  it('küçük haritada boşlukların toplamı haritayı aşmaz', async () => {
    const p = await renderRoute(250);

    expect(p.top + p.bottom).toBeLessThanOrEqual(150);
    expect(p.bottom).toBeGreaterThan(p.top);
  });

  it('mapPadding kullanılabilir alandan düşülür', () => {
    const p = clampPadding(
      { top: 56, right: 56, bottom: 156, left: 56 },
      { width: 400, height: 600 },
      { top: 400, right: 0, bottom: 0, left: 0 },
    );
    expect(p.top + p.bottom).toBeLessThanOrEqual(120);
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
