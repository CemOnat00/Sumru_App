import { act, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { PixelRatio, Platform } from 'react-native';

import { SumruMap, type SumruMapHandle } from '@/components/map';
import { mapMock } from '@/test/map-mock';
import { DEFAULT_REGION } from '@/config/default-region';
import tr from '@/i18n/locales/tr.json';

const ROUTE = [
  { latitude: 1, longitude: 2 },
  { latitude: 3, longitude: 4 },
  { latitude: 5, longitude: 6 },
];

// Not: react-native-maps taklittir (src/test/setup.ts). Bu testler "prop doğru geçti"yi sınar;
// harita çizimi, işaretçi erişilebilirliği ve sağlayıcı davranışı cihazda doğrulanmadı.

const mockIsConfigured = jest.fn<boolean, []>();
jest.mock('@/config/maps', () => ({ isGoogleMapsConfigured: () => mockIsConfigured() }));

beforeEach(() => {
  mockIsConfigured.mockReturnValue(false);
});

describe('SumruMap', () => {
  it('bölge verilmezse varsayılan bölgeyi ayar dosyasından alır', async () => {
    await render(<SumruMap accessibilityLabel="harita" />);

    expect(screen.getByTestId('mock-map-view').props.initialRegion).toEqual(DEFAULT_REGION);
  });

  it('OpenStreetMap atfını görünür metin olarak gösterir', async () => {
    await render(<SumruMap accessibilityLabel="harita" />);

    expect(screen.getByText(tr.map.attribution)).toBeTruthy();
  });

  it('polyline koordinatlarını haritaya iletir', async () => {
    await render(<SumruMap accessibilityLabel="harita" polyline={ROUTE} />);

    expect(screen.getByTestId('mock-polyline').props.coordinates).toEqual(ROUTE);
  });

  it('etiketi ayrı accessible öğeye verir; sarmalayıcı ve MapView accessible olmaz', async () => {
    await render(
      <SumruMap accessibilityLabel="harita" accessibilityHint="ipucu" testID="sumru-map" />,
    );

    const label = screen.getByTestId('map-label');
    expect(label.props.accessible).toBe(true);
    expect(label.props.accessibilityLabel).toBe('harita');
    expect(label.props.accessibilityHint).toBe('ipucu');
    expect(label.props.pointerEvents).toBe('none');
    const wrapper = screen.getByTestId('sumru-map');
    expect(wrapper.props.accessible).toBeUndefined();
    expect(wrapper.props.accessibilityLabel).toBeUndefined();
    const mapProps = screen.getByTestId('mock-map-view').props;
    expect(mapProps.accessible).toBeUndefined();
    expect(mapProps.accessibilityLabel).toBeUndefined();
  });

  it('atıf ve anahtar notu en az 2.0 yazı ölçeğine izin verir', async () => {
    await render(<SumruMap accessibilityLabel="harita" />);

    expect(screen.getByText(tr.map.attribution).props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(
      2,
    );
    expect(screen.getByText(tr.map.noKey).props.maxFontSizeMultiplier).toBeGreaterThanOrEqual(2);
  });

  it('mapPadding verilmezse sıfır dolgu, verilirse yalnızca verilen kenarları iletir', async () => {
    const { rerender } = await render(<SumruMap accessibilityLabel="harita" />);
    expect(screen.getByTestId('mock-map-view').props.mapPadding).toEqual({
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    });

    await rerender(<SumruMap accessibilityLabel="harita" mapPadding={{ top: 120 }} />);
    expect(screen.getByTestId('mock-map-view').props.mapPadding).toEqual({
      top: 120,
      right: 0,
      bottom: 0,
      left: 0,
    });
  });

  it('tek noktalı çizgiyi çizmez', async () => {
    await render(<SumruMap accessibilityLabel="harita" polyline={[ROUTE[0]]} />);

    expect(screen.queryByTestId('mock-polyline')).toBeNull();
  });

  it('anahtarlı dalda Google sağlayıcısını seçer ve anahtar notunu göstermez', async () => {
    mockIsConfigured.mockReturnValue(true);
    await render(<SumruMap accessibilityLabel="harita" />);

    expect(screen.getByTestId('mock-map-view').props.provider).toBe('google');
    expect(screen.queryByText(tr.map.noKey)).toBeNull();
  });

  it('anahtarsız dalda sağlayıcıyı zorlamaz ve (geliştirme derlemesinde) not gösterir', async () => {
    await render(<SumruMap accessibilityLabel="harita" />);

    expect(screen.getByTestId('mock-map-view').props.provider).toBeUndefined();
    expect(screen.getByText(tr.map.noKey)).toBeTruthy();
  });

  it('anahtarsız notu üretim derlemesinde (__DEV__ false) göstermez', async () => {
    const original = (globalThis as { __DEV__?: boolean }).__DEV__;
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    try {
      await render(<SumruMap accessibilityLabel="harita" />);
      expect(screen.queryByText(tr.map.noKey)).toBeNull();
      expect(screen.getByText(tr.map.attribution)).toBeTruthy();
    } finally {
      (globalThis as { __DEV__?: boolean }).__DEV__ = original;
    }
  });

  it('işaretçileri key, title (= etiket) ve accessibilityLabel ile eşler, tracksViewChanges kapalıdır', async () => {
    const markers = [
      {
        id: 'a',
        coordinate: { latitude: 1, longitude: 2 },
        title: 'Başlık A',
        accessibilityLabel: 'Etiket A',
      },
      { id: 'b', coordinate: { latitude: 3, longitude: 4 }, title: 'Başlık B' },
    ];
    await render(<SumruMap accessibilityLabel="harita" markers={markers} />);

    const rendered = screen.getAllByTestId('mock-marker');
    expect(rendered).toHaveLength(2);
    // Google SDK title'dan okuyabilir: title tam etiketle aynıdır; description gönderilmez.
    expect(rendered[0].props.title).toBe('Etiket A');
    expect(rendered[0].props.description).toBeUndefined();
    expect(rendered[0].props.accessibilityLabel).toBe('Etiket A');
    expect(rendered[0].props.coordinate).toEqual({ latitude: 1, longitude: 2 });
    // Özel görünümsüz işaretçi hemen dondurulur.
    expect(rendered[0].props.tracksViewChanges).toBe(false);
    expect(rendered[1].props.title).toBe('Başlık B');
    // Etiket verilmezse title yedeği kullanılır.
    expect(rendered[1].props.accessibilityLabel).toBe('Başlık B');
  });

  it('bölge değişimini yalnızca bölge alanlarıyla onRegionChange a iletir', async () => {
    const onRegionChange = jest.fn();
    await render(<SumruMap accessibilityLabel="harita" onRegionChange={onRegionChange} />);

    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    const region = { latitude: 1, longitude: 2, latitudeDelta: 0.1, longitudeDelta: 0.2 };
    screen.getByTestId('mock-map-view').props.onRegionChangeComplete({ ...region, ekstra: 1 });

    expect(onRegionChange).toHaveBeenCalledWith(region);
  });

  it('routeLine: beyaz kenarlıklı kalın çizgi + başlangıç/bitiş işaretçileri etiketli', async () => {
    await render(
      <SumruMap
        accessibilityLabel="harita"
        routeLine={{ coordinates: ROUTE, startLabel: 'Başlangıç: A', endLabel: 'Hedef: B' }}
      />,
    );

    const line = screen.getByTestId('route-line');
    const casing = screen.getByTestId('route-casing');
    expect(line.props.coordinates).toEqual(ROUTE);
    expect(casing.props.strokeWidth).toBeGreaterThan(line.props.strokeWidth);
    expect(casing.props.strokeColor).not.toBe(line.props.strokeColor);
    const markers = screen.getAllByTestId('mock-marker');
    expect(markers.map((m) => m.props.accessibilityLabel)).toEqual(['Başlangıç: A', 'Hedef: B']);
    expect(markers[0].props.coordinate).toEqual(ROUTE[0]);
    expect(markers[1].props.coordinate).toEqual(ROUTE[2]);
  });

  it('routeLine tek noktaysa çizilmez; harita hazır olunca çizgiye sığdırılır', async () => {
    await render(
      <SumruMap
        accessibilityLabel="harita"
        routeLine={{ coordinates: [ROUTE[0]], startLabel: 'a', endLabel: 'b' }}
      />,
    );
    expect(screen.queryByTestId('route-line')).toBeNull();
    await screen.unmount();

    await render(
      <SumruMap
        accessibilityLabel="harita"
        routeLine={{ coordinates: ROUTE, startLabel: 'a', endLabel: 'b' }}
      />,
    );
    expect(mapMock.fitToCoordinates).not.toHaveBeenCalled();
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    expect(mapMock.fitToCoordinates).toHaveBeenCalledWith(ROUTE, {
      edgePadding: expect.objectContaining({ top: expect.any(Number) }),
      animated: true,
    });
  });

  it('ilk sığdırma getMapBoundaries okumasından sonra yapılır; pencere kapalı, bölge güncellenir', async () => {
    const order: string[] = [];
    mapMock.getMapBoundaries.mockImplementation(async () => {
      order.push('okuma');
      return { northEast: { latitude: 2, longitude: 2 }, southWest: { latitude: 1, longitude: 1 } };
    });
    mapMock.fitToCoordinates.mockImplementation(() => order.push('sığdırma'));
    await render(
      <SumruMap
        accessibilityLabel="harita"
        routeLine={{ coordinates: ROUTE, startLabel: 'a', endLabel: 'b' }}
      />,
    );
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    expect(order).toEqual(['okuma', 'sığdırma']);
    mapMock.fitToCoordinates.mockReset();
  });

  it.each(['android', 'ios'])(
    'sığdırma kenar boşluğu %s için yoğunlukla çarpılmaz (yerel taraf kendisi çarpar)',
    async (os) => {
      const platform = jest.replaceProperty(Platform, 'OS', os as 'android' | 'ios');
      const ratio = jest.spyOn(PixelRatio, 'get').mockReturnValue(2.625);
      await render(
        <SumruMap
          accessibilityLabel="harita"
          routeLine={{ coordinates: ROUTE, startLabel: 'a', endLabel: 'b' }}
        />,
      );
      await act(async () => {
        screen.getByTestId('mock-map-view').props.onMapReady();
      });
      expect(mapMock.fitToCoordinates).toHaveBeenCalledWith(ROUTE, {
        edgePadding: { top: 56, right: 56, bottom: 56, left: 56 },
        animated: true,
      });
      ratio.mockRestore();
      platform.restore();
    },
  );

  it('rota çizgisi değişince yeniden sığdırır; aynı çizgiyle yeniden render sığdırmaz', async () => {
    const line = { coordinates: ROUTE, startLabel: 'a', endLabel: 'b' };
    const { rerender } = await render(<SumruMap accessibilityLabel="harita" routeLine={line} />);
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1);

    await rerender(<SumruMap accessibilityLabel="harita" routeLine={line} />);
    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(1);

    await rerender(
      <SumruMap
        accessibilityLabel="harita"
        routeLine={{ ...line, coordinates: [ROUTE[0], ROUTE[1]] }}
      />,
    );
    expect(mapMock.fitToCoordinates).toHaveBeenCalledTimes(2);
  });

  it('sığdırmadan sonra yakınlaştırma, sığdırılmış bölgeden devam eder', async () => {
    const ref = createRef<SumruMapHandle>();
    await render(
      <SumruMap
        ref={ref}
        accessibilityLabel="harita"
        routeLine={{ coordinates: ROUTE, startLabel: 'a', endLabel: 'b' }}
      />,
    );
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onMapReady();
    });
    const fitted = { latitude: 3, longitude: 4, latitudeDelta: 4, longitudeDelta: 4 };
    await act(async () => {
      screen.getByTestId('mock-map-view').props.onRegionChangeComplete(fitted);
    });
    ref.current?.zoomIn();
    expect(mapMock.animateToRegion).toHaveBeenLastCalledWith(
      expect.objectContaining({ latitude: 3, latitudeDelta: 2 }),
      expect.any(Number),
    );
  });

  it('rota çizgisi kenarlığı 1, çizgi 2 zIndex ile çizilir', async () => {
    await render(
      <SumruMap
        accessibilityLabel="harita"
        routeLine={{ coordinates: ROUTE, startLabel: 'a', endLabel: 'b' }}
      />,
    );
    expect(screen.getByTestId('route-casing').props.zIndex).toBe(1);
    expect(screen.getByTestId('route-line').props.zIndex).toBe(2);
  });
});
