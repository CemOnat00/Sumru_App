import { act, render, screen } from '@testing-library/react-native';

import { SumruMap } from '@/components/map';
import type { MapMarkerData, MapMarkerKind } from '@/components/map';
import tr from '@/i18n/locales/tr.json';

// Not: react-native-maps taklittir; şekil, ikon ve etiketin cihazda görünümü ve TalkBack/
// VoiceOver'ın işaretçi etiketini okuması doğrulanmadı.

const KINDS: MapMarkerKind[] = ['ramp', 'elevator', 'accessible_wc', 'accessible_parking'];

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
    expect(screen.getByText(type)).toBeTruthy();
    expect(screen.getByTestId(`point-marker-${kind}`)).toBeTruthy();
    expect(screen.queryByText(tr.points.status.pending)).toBeNull();
    const m = screen.getByTestId('mock-marker');
    expect(m.props.accessibilityLabel).toBe(`${type}, Ad ${kind}`);
    expect(m.props.title).toBe(`Ad ${kind}`);
  });

  it('tür adları karar metinleriyle aynıdır', () => {
    expect(tr.points.type).toEqual({
      ramp: 'Rampa',
      elevator: 'Asansör',
      accessible_wc: 'Engelli WC',
      accessible_parking: 'Engelli otopark',
    });
  });

  it.each(KINDS)('%s pending: "Onay bekliyor" yazısı ve etiket eki', async (kind) => {
    await render(
      <SumruMap accessibilityLabel="harita" markers={[marker(kind, { status: 'pending' })]} />,
    );

    expect(screen.getByText(tr.points.status.pending)).toBeTruthy();
    expect(screen.getByText(tr.points.type[kind])).toBeTruthy();
    expect(screen.getByTestId('mock-marker').props.accessibilityLabel).toBe(
      `${tr.points.type[kind]}, Ad ${kind}, onay bekliyor`,
    );
  });

  it('ad boşsa etikette tür adı yedek olarak kullanılır', async () => {
    await render(
      <SumruMap accessibilityLabel="harita" markers={[marker('ramp', { title: ' ' })]} />,
    );

    expect(screen.getByTestId('mock-marker').props.accessibilityLabel).toBe('Rampa, Rampa');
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
