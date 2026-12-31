import { act, isHiddenFromAccessibility, render, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';

import { SumruMap } from '@/components/map';
import type { MapMarkerData, MapMarkerKind } from '@/components/map';
import tr from '@/i18n/locales/tr.json';

// Not: react-native-maps taklittir; şekil, ikon ve etiketin cihazda görünümü ve TalkBack/
// VoiceOver'ın işaretçi etiketini okuması doğrulanmadı.

const KINDS: MapMarkerKind[] = [
  'ramp',
  'elevator',
  'accessible_wc',
  'accessible_parking',
  'entrance',
];

const HIDDEN = { includeHiddenElements: true };

const marker = (kind: MapMarkerKind, over: Partial<MapMarkerData> = {}): MapMarkerData => ({
  id: kind,
  coordinate: { latitude: 1, longitude: 2 },
  title: `Ad ${kind}`,
  kind,
  status: 'approved',
  ...over,
});

describe('nokta işaretçileri', () => {
  it.each(KINDS)('%s: görünür tür adı ve ekran okuyucu etiketi', async (kind) => {
    await render(<SumruMap accessibilityLabel="harita" markers={[marker(kind)]} />);

    const type = tr.points.type[kind];
    // Çizim ekran okuyucudan gizlidir (anlam Marker etiketinde); metin yine de görsel olarak var
    // (biri yer tutucu kopya).
    expect(screen.getAllByText(type, HIDDEN).length).toBeGreaterThanOrEqual(1);
    const view = screen.getByTestId(`point-marker-${kind}`, HIDDEN);
    expect(isHiddenFromAccessibility(view)).toBe(true);
    expect(screen.queryByText(type)).toBeNull();
    expect(screen.queryByText(tr.points.status.pending, HIDDEN)).toBeNull();
    const m = screen.getByTestId('mock-marker');
    expect(m.props.accessibilityLabel).toBe(`${type}, Ad ${kind}`);
    expect(m.props.title).toBe(`${type}, Ad ${kind}`);
    expect(m.props.description).toBeUndefined();
  });

  it('tür adları karar metinleriyle aynıdır', () => {
    expect(tr.points.type).toEqual({
      ramp: 'Rampa',
      elevator: 'Asansör',
      accessible_wc: 'Engelli WC',
      accessible_parking: 'Engelli otopark',
      entrance: 'Giriş',
    });
  });

  it.each(KINDS)('%s pending: "Onay bekliyor" yazısı ve etiket eki', async (kind) => {
    await render(
      <SumruMap accessibilityLabel="harita" markers={[marker(kind, { status: 'pending' })]} />,
    );

    expect(screen.getAllByText(tr.points.status.pending, HIDDEN).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(tr.points.type[kind], HIDDEN).length).toBeGreaterThanOrEqual(1);
    const expected = `${tr.points.type[kind]}, Ad ${kind}, onay bekliyor`;
    expect(screen.getByTestId('mock-marker').props.accessibilityLabel).toBe(expected);
    expect(screen.getByTestId('mock-marker').props.title).toBe(expected);
  });

  it('ad boşsa etikette yalnızca tür yazar (tekrar yok); pending eki korunur', async () => {
    const { rerender } = await render(
      <SumruMap accessibilityLabel="harita" markers={[marker('ramp', { title: ' ' })]} />,
    );
    expect(screen.getByTestId('mock-marker').props.accessibilityLabel).toBe('Rampa');

    await rerender(
      <SumruMap
        accessibilityLabel="harita"
        markers={[marker('ramp', { title: '', status: 'pending' })]}
      />,
    );
    expect(screen.getByTestId('mock-marker').props.accessibilityLabel).toBe('Rampa, onay bekliyor');
  });

  it('özel accessibilityLabel verilse de pending eki kaybolmaz', async () => {
    await render(
      <SumruMap
        accessibilityLabel="harita"
        markers={[marker('ramp', { accessibilityLabel: 'Özel', status: 'pending' })]}
      />,
    );

    expect(screen.getByTestId('mock-marker').props.accessibilityLabel).toBe('Özel, onay bekliyor');
  });

  it('unmount olunca dondurma zamanlayıcısı temizlenir', async () => {
    jest.useFakeTimers();
    try {
      const clear = jest.spyOn(globalThis, 'clearTimeout');
      const { unmount } = await render(
        <SumruMap accessibilityLabel="harita" markers={[marker('ramp')]} />,
      );
      clear.mockClear();

      await unmount();

      expect(clear).toHaveBeenCalled();
      clear.mockRestore();
    } finally {
      jest.useRealTimers();
    }
  });

  it('yazı ölçeği değişince işaretçi yeniden bağlanır (yeniden çizim için izleme açılır)', async () => {
    jest.useFakeTimers();
    const original = Dimensions.get('window');
    try {
      await render(<SumruMap accessibilityLabel="harita" markers={[marker('ramp')]} />);
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(screen.getByTestId('mock-marker').props.tracksViewChanges).toBe(false);

      await act(async () => {
        Dimensions.set({ window: { ...original, fontScale: original.fontScale + 1 } });
      });

      expect(screen.getByTestId('mock-marker').props.tracksViewChanges).toBe(true);
    } finally {
      jest.useRealTimers();
      await act(async () => {
        Dimensions.set({ window: original });
      });
    }
  });

  it('özel görünüm ilk çizimden sonra dondurulur (tracksViewChanges=false)', async () => {
    jest.useFakeTimers();
    try {
      await render(<SumruMap accessibilityLabel="harita" markers={[marker('ramp')]} />);
      expect(screen.getByTestId('mock-marker').props.tracksViewChanges).toBe(true);

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });

      expect(screen.getByTestId('mock-marker').props.tracksViewChanges).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([false, true])(
    'şekil 32 pt, dokunma alanı ve seçili çerçeve 44 pt (seçili: %s)',
    async (selected) => {
      await render(
        <SumruMap
          accessibilityLabel="harita"
          markers={[marker('ramp')]}
          focusedMarkerId={selected ? 'ramp' : undefined}
        />,
      );
      const box = screen.getByTestId(
        selected ? 'point-marker-selected' : 'marker-touch-box',
        HIDDEN,
      );
      expect(StyleSheet.flatten(box.props.style)).toMatchObject({ width: 44, height: 44 });
      const svg = box.queryAll((n) => n.props.vbWidth === 44 || n.props.viewBox === '0 0 44 44')[0];
      expect(StyleSheet.flatten(svg.props.style)).toMatchObject({ width: 32, height: 32 });
      const [label] = screen.getAllByText(tr.points.type.ramp, HIDDEN);
      expect(StyleSheet.flatten(label.props.style).fontSize).toBe(12);
    },
  );

  it('120 noktayı çizer', async () => {
    const markers: MapMarkerData[] = Array.from({ length: 120 }, (_, i) => ({
      id: `m${i}`,
      coordinate: { latitude: 1 + i * 0.0001, longitude: 2 },
      title: `Nokta ${i}`,
      kind: KINDS[i % 4],
      status: i % 3 === 0 ? 'pending' : 'approved',
    }));

    await render(<SumruMap accessibilityLabel="harita" markers={markers} />);

    expect(screen.getAllByTestId('mock-marker')).toHaveLength(120);
  });
});
